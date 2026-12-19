/**
 * 既存アカウントを Nagi のサーバーへ引っ越す手順（AUTH-16）。画面から切り離した状態機械で、
 * 秘密（パスワード・トークン・署名済みの操作）はこのオブジェクトのメモリにだけ置く。
 */
import { normalizeHandle } from '$lib/atproto/handle';
import { createXrpc, XrpcError, type BinaryResponse, type CallOptions, type Xrpc } from './xrpc';

export const NAGI_PDS_URL = 'https://pds.nagi.nexus';
export const BLUESKY_ENTRYWAY_URL = 'https://bsky.social';
const PUBLIC_APPVIEW_URL = 'https://public.api.bsky.app';
const PLC_DIRECTORY_URL = 'https://plc.directory';
/** Nagi のサーバーの取り込みの上限（MAX_BLOB_SIZE）と Cloudflare の上限に合わせる。 */
export const MAX_REPO_BYTES = 100 * 1024 * 1024;
const BLOB_CONCURRENCY = 4;
const MAX_RATE_LIMIT_WAIT_MS = 60_000;

export type BlockReason =
	'not-plc' | 'already-here' | 'too-large' | 'handle-not-found' | 'private-space';

export type ErrorKind =
	| 'wrong-password'
	| 'app-password'
	| 'rate-limited'
	| 'network'
	| 'handle-taken'
	| 'handle-invalid'
	| 'email-taken'
	| 'email-invalid'
	| 'invite'
	| 'password-weak'
	| 'code-invalid'
	| 'code-expired'
	| 'unknown';

export type CopyStep = 'repo' | 'blobs' | 'preferences' | 'request-code';
export type FinishStep = 'refresh' | 'submit' | 'activate' | 'deactivate';
export const FINISH_STEPS: readonly FinishStep[] = ['refresh', 'submit', 'activate', 'deactivate'];

export type Stage =
	| { name: 'start' }
	| { name: 'source-code' }
	| { name: 'blocked'; reason: BlockReason }
	| { name: 'account' }
	| { name: 'verify-email' }
	| { name: 'copying'; step: CopyStep; done?: number; total?: number }
	| { name: 'plc-code' }
	| { name: 'confirm' }
	| { name: 'finishing'; step: FinishStep }
	| { name: 'cancelled' }
	| { name: 'done' };

export type MoveInState = {
	stage: Stage;
	busy: boolean;
	error?: ErrorKind;
	source?: { did: string; handle: string };
	server?: { inviteCodeRequired: boolean; domains: string[] };
	suggestedHandle?: string;
	account?: { handle: string; email: string };
	missingBlobs: number;
	preferencesCopied: boolean;
	finished: Record<FinishStep, boolean>;
};

type Session = { service: string; accessJwt: string; refreshJwt: string };
type Source = { did: string; handle: string; pds: string; loginService: string };
type ServerInfo = { did: string; inviteCodeRequired: boolean; domains: string[] };
type PendingAccount = { handle: string; email: string; password: string; inviteCode?: string };

export type MoveInDeps = {
	fetch?: (input: string, init?: RequestInit) => Promise<Response>;
	sleep?: (ms: number) => Promise<void>;
	/** ログイン中の本人が非公開データを自分の PDS の space に置いているか。 */
	usesPrivateSpace?: (did: string) => boolean;
	onChange?: (state: MoveInState) => void;
};

/** アプリパスワードのトークンは scope が com.atproto.appPass* になる。署名は検証しない（案内のためだけに読む）。 */
export function isAppPasswordToken(jwt: string): boolean {
	try {
		const payload = jwt.split('.')[1];
		const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
		return typeof json.scope === 'string' && json.scope.startsWith('com.atproto.appPass');
	} catch {
		return false;
	}
}

/** `*.bsky.social` は Nagi のドメインへ、独自ドメインはそのまま提案する。 */
export function suggestHandle(current: string, domains: string[]): string {
	const domain = (domains[0] ?? '.nagi.nexus').replace(/^\.?/, '.');
	if (current.endsWith('.bsky.social')) return current.slice(0, -'.bsky.social'.length) + domain;
	return current;
}

/** 短い名前（ドットなし）にはサーバーのドメインを足す。 */
export function fullHandle(input: string, domains: string[]): string {
	const handle = normalizeHandle(input);
	if (handle.includes('.')) return handle;
	return handle + (domains[0] ?? '.nagi.nexus').replace(/^\.?/, '.');
}

export function classifyError(error: unknown): ErrorKind {
	if (!(error instanceof XrpcError)) return 'unknown';
	if (error.status === 0) return 'network';
	if (error.status === 429) return 'rate-limited';
	switch (error.error) {
		case 'AppPassword':
			return 'app-password';
		case 'AuthenticationRequired':
		case 'AuthenticationFailed':
		case 'InvalidPassword':
			return 'wrong-password';
		case 'HandleTaken':
		case 'HandleNotAvailable':
			return 'handle-taken';
		case 'InvalidHandle':
		case 'UnsupportedDomain':
			return 'handle-invalid';
		case 'EmailTaken':
			return 'email-taken';
		case 'InvalidEmail':
			return 'email-invalid';
		case 'InvalidInviteCode':
		case 'InviteCodeRequired':
			return 'invite';
		case 'ExpiredToken':
			return 'code-expired';
		case 'InvalidToken':
		case 'InvalidCode':
		case 'IdentifierMismatch':
			return 'code-invalid';
	}
	if (error.error === 'InvalidRequest' && /password/i.test(error.message)) return 'password-weak';
	return 'unknown';
}

export class MoveInFlow {
	private readonly xrpc: Xrpc;
	private readonly sleep: (ms: number) => Promise<void>;
	private readonly deps: MoveInDeps;
	private state: MoveInState = {
		stage: { name: 'start' },
		busy: false,
		missingBlobs: 0,
		preferencesCopied: false,
		finished: { refresh: false, submit: false, activate: false, deactivate: false },
	};
	// ここから下が秘密。端末に保存しない。
	private loginInput?: { identifier: string; password: string };
	private sourceInfo?: Source;
	private serverInfo?: ServerInfo;
	private sourceSession?: Session;
	private destSession?: Session;
	private pending?: PendingAccount;
	private car?: Uint8Array;
	private signedOperation?: unknown;

	constructor(deps: MoveInDeps = {}) {
		this.deps = deps;
		this.xrpc = createXrpc(deps.fetch);
		this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
	}

	get snapshot(): MoveInState {
		return this.state;
	}

	/** 台帳へ提出した後は中止できない（D5）。 */
	get canCancel(): boolean {
		return !this.state.finished.submit && this.state.stage.name !== 'done';
	}

	private set(patch: Partial<MoveInState>) {
		this.state = { ...this.state, ...patch };
		this.deps.onChange?.(this.state);
	}

	private async run(task: () => Promise<void>): Promise<void> {
		if (this.state.busy) return;
		this.set({ busy: true, error: undefined });
		try {
			await task();
			this.set({ busy: false });
		} catch (error) {
			if (error instanceof DOMException && error.name === 'AbortError') throw error;
			this.set({ busy: false, error: classifyError(error) });
		}
	}

	/** トークンが切れていたら1回だけ更新して呼び直す。 */
	private async authed<T>(
		session: Session,
		nsid: string,
		options: CallOptions = {},
		service = session.service,
	): Promise<T> {
		try {
			return await this.xrpc.call<T>(service, nsid, { ...options, token: session.accessJwt });
		} catch (error) {
			if (!(error instanceof XrpcError) || error.error !== 'ExpiredToken') throw error;
			const refreshed = await this.xrpc.call<{ accessJwt: string; refreshJwt: string }>(
				session.service,
				'com.atproto.server.refreshSession',
				{ token: session.refreshJwt, body: { json: {} } },
			);
			session.accessJwt = refreshed.accessJwt;
			session.refreshJwt = refreshed.refreshJwt;
			return this.xrpc.call<T>(service, nsid, { ...options, token: session.accessJwt });
		}
	}

	private async resolveDid(identifier: string): Promise<string | undefined> {
		if (identifier.startsWith('did:')) return identifier;
		// D2: まず Nagi のサーバーに解決を頼む。引けないときだけ Bluesky の公開 API に頼る。
		for (const service of [NAGI_PDS_URL, PUBLIC_APPVIEW_URL]) {
			try {
				const { did } = await this.xrpc.call<{ did: string }>(
					service,
					'com.atproto.identity.resolveHandle',
					{ params: { handle: identifier } },
				);
				if (did) return did;
			} catch (error) {
				if (error instanceof XrpcError && error.status === 0) throw error;
			}
		}
		return undefined;
	}

	private async resolvePds(did: string): Promise<string> {
		const url = `${PLC_DIRECTORY_URL}/${encodeURIComponent(did)}`;
		let response: Response;
		try {
			response = await (this.deps.fetch ?? fetch)(url);
		} catch {
			throw new XrpcError(0, 'NetworkError', 'plc directory');
		}
		if (!response.ok) throw new XrpcError(response.status, 'NotFound', 'DID document');
		const doc = (await response.json()) as {
			service?: { id: string; serviceEndpoint?: unknown }[];
		};
		const endpoint = doc.service?.find((s) => s.id.endsWith('#atproto_pds'))?.serviceEndpoint;
		if (typeof endpoint !== 'string') throw new XrpcError(404, 'NotFound', 'PDS');
		return endpoint.replace(/\/$/, '');
	}

	/** 1. 移転元を調べてログインし、リポジトリを取ってくる。 */
	start(input: { handle: string; password: string }): Promise<void> {
		return this.run(async () => {
			const identifier = normalizeHandle(input.handle);
			const did = await this.resolveDid(identifier);
			if (!did) return this.set({ stage: { name: 'blocked', reason: 'handle-not-found' } });
			if (!did.startsWith('did:plc:'))
				return this.set({ stage: { name: 'blocked', reason: 'not-plc' } });
			if (this.deps.usesPrivateSpace?.(did))
				return this.set({ stage: { name: 'blocked', reason: 'private-space' } });
			const pds = await this.resolvePds(did);
			if (new URL(pds).origin === new URL(NAGI_PDS_URL).origin)
				return this.set({ stage: { name: 'blocked', reason: 'already-here' } });
			const loginService = new URL(pds).hostname.endsWith('.host.bsky.network')
				? BLUESKY_ENTRYWAY_URL
				: pds;
			this.sourceInfo = { did, handle: identifier, pds, loginService };
			this.loginInput = { identifier, password: input.password };
			await this.login();
		});
	}

	/** 移転元が2段階認証を求めたとき、メールの確認コードを添えてログインし直す。 */
	submitSourceCode(code: string): Promise<void> {
		return this.run(() => this.login(code.trim()));
	}

	private async login(authFactorToken?: string) {
		const source = this.sourceInfo;
		const input = this.loginInput;
		if (!source || !input) throw new Error('start first');
		let session: { accessJwt: string; refreshJwt: string; did: string; handle: string };
		try {
			session = await this.xrpc.call(source.loginService, 'com.atproto.server.createSession', {
				body: {
					json: {
						identifier: input.identifier,
						password: input.password,
						...(authFactorToken ? { authFactorToken } : {}),
					},
				},
			});
		} catch (error) {
			if (error instanceof XrpcError && error.error === 'AuthFactorTokenRequired') {
				this.set({ stage: { name: 'source-code' } });
				return;
			}
			throw error;
		}
		// D2: パスワードはログインに使ったらすぐ手放す。
		this.loginInput = undefined;
		if (session.did !== source.did) throw new XrpcError(400, 'DidMismatch', 'did mismatch');
		if (isAppPasswordToken(session.accessJwt)) {
			this.set({ stage: { name: 'start' } });
			throw new XrpcError(400, 'AppPassword', 'app password');
		}
		this.sourceSession = {
			service: source.loginService,
			accessJwt: session.accessJwt,
			refreshJwt: session.refreshJwt,
		};
		source.handle = session.handle;

		const server = await this.xrpc.call<{
			did: string;
			inviteCodeRequired?: boolean;
			availableUserDomains?: string[];
		}>(NAGI_PDS_URL, 'com.atproto.server.describeServer');
		this.serverInfo = {
			did: server.did,
			inviteCodeRequired: server.inviteCodeRequired ?? false,
			domains: server.availableUserDomains ?? [],
		};
		if (await this.destinationIsActive(source.did)) {
			this.set({ stage: { name: 'blocked', reason: 'already-here' } });
			return;
		}
		const repo = await this.fetchRepo();
		if (!repo) {
			this.set({ stage: { name: 'blocked', reason: 'too-large' } });
			return;
		}
		this.car = repo;
		this.set({
			stage: { name: 'account' },
			source: { did: source.did, handle: source.handle },
			server: {
				inviteCodeRequired: this.serverInfo.inviteCodeRequired,
				domains: this.serverInfo.domains,
			},
			suggestedHandle: suggestHandle(source.handle, this.serverInfo.domains),
		});
	}

	/** 有効なアカウントがあれば引っ越し済み。無効のまま残ったもの（途中で止まったもの）は続きとして扱う。 */
	private async destinationIsActive(did: string): Promise<boolean> {
		try {
			await this.xrpc.call(NAGI_PDS_URL, 'com.atproto.repo.describeRepo', {
				params: { repo: did },
			});
			return true;
		} catch (error) {
			if (error instanceof XrpcError && error.status >= 400 && error.status < 500) return false;
			throw error;
		}
	}

	private async fetchRepo(): Promise<Uint8Array | undefined> {
		const source = this.sourceInfo!;
		const { bytes } = await this.xrpc.call<BinaryResponse>(source.pds, 'com.atproto.sync.getRepo', {
			params: { did: source.did },
			binary: true,
		});
		return bytes.byteLength > MAX_REPO_BYTES ? undefined : bytes;
	}

	/** 2. Nagi のサーバーに、無効の状態でアカウントを作る（サービス認証つき）。 */
	prepareAccount(input: {
		handle: string;
		email: string;
		password: string;
		inviteCode?: string;
	}): Promise<void> {
		return this.run(async () => {
			const server = this.serverInfo!;
			this.pending = {
				handle: fullHandle(input.handle, server.domains),
				email: input.email.trim(),
				password: input.password,
				inviteCode: input.inviteCode?.trim() || undefined,
			};
			await this.createAccount();
		});
	}

	/** Nagi のサーバーの確認メールを送り直す。無効のアカウントへの createAccount は再送として扱われる。 */
	resendEmail(): Promise<void> {
		return this.run(() => this.createAccount());
	}

	private async createAccount() {
		const source = this.sourceInfo!;
		const server = this.serverInfo!;
		const pending = this.pending!;
		const { token } = await this.authed<{ token: string }>(
			this.sourceSession!,
			'com.atproto.server.getServiceAuth',
			{ params: { aud: server.did, lxm: 'com.atproto.server.createAccount' } },
			source.pds,
		);
		const created = await this.xrpc.call<{
			accessJwt: string;
			refreshJwt: string;
			did: string;
			handle: string;
			verificationRequired?: boolean;
		}>(NAGI_PDS_URL, 'com.atproto.server.createAccount', {
			token,
			body: {
				json: {
					did: source.did,
					handle: pending.handle,
					email: pending.email,
					password: pending.password,
					...(pending.inviteCode ? { inviteCode: pending.inviteCode } : {}),
				},
			},
		});
		if (created.did !== source.did) throw new XrpcError(400, 'DidMismatch', 'did mismatch');
		this.destSession = {
			service: NAGI_PDS_URL,
			accessJwt: created.accessJwt,
			refreshJwt: created.refreshJwt,
		};
		this.set({
			account: { handle: created.handle, email: pending.email },
			stage: { name: 'verify-email' },
		});
		if (created.verificationRequired === false) await this.copy();
	}

	/** 3. Nagi のサーバーから届いた確認コードを確かめ、コピーへ進む（D3）。 */
	verifyEmail(code: string): Promise<void> {
		return this.run(async () => {
			await this.xrpc.call(NAGI_PDS_URL, '_account.verifyToken', {
				body: { json: { token: code.trim(), identifier: this.pending!.email } },
			});
			// 新しいパスワードは確認メールの再送にだけ要る。確認が済んだら手放す。
			this.pending = { ...this.pending!, password: '' };
			await this.copy();
		});
	}

	/** コピーの途中で失敗したときの再試行。 */
	retryCopy(): Promise<void> {
		return this.run(() => this.copy());
	}

	private async copy() {
		const dest = this.destSession!;
		const source = this.sourceSession!;
		this.set({ stage: { name: 'copying', step: 'repo' } });
		await this.authed(dest, 'com.atproto.repo.importRepo', {
			body: { bytes: this.car!, encoding: 'application/vnd.ipld.car' },
		});
		await this.copyMissingBlobs(true);
		this.set({ stage: { name: 'copying', step: 'preferences' } });
		try {
			const { preferences } = await this.authed<{ preferences: unknown[] }>(
				source,
				'app.bsky.actor.getPreferences',
				{},
				this.sourceInfo!.pds,
			);
			await this.authed(dest, 'app.bsky.actor.putPreferences', {
				body: { json: { preferences } },
			});
			this.set({ preferencesCopied: true });
		} catch {
			// 設定は引っ越しに必須ではない。コピーできなかったことだけ最終確認で示す。
			this.set({ preferencesCopied: false });
		}
		this.set({ stage: { name: 'copying', step: 'request-code' } });
		await this.requestPlcCode();
	}

	private async listMissingBlobs(): Promise<string[]> {
		const cids: string[] = [];
		let cursor: string | undefined;
		do {
			const page = await this.authed<{ blobs: { cid: string }[]; cursor?: string }>(
				this.destSession!,
				'com.atproto.repo.listMissingBlobs',
				{ params: { limit: 500, cursor } },
			);
			cids.push(...page.blobs.map((blob) => blob.cid));
			cursor = page.blobs.length ? page.cursor : undefined;
		} while (cursor);
		return cids;
	}

	private async copyMissingBlobs(showProgress: boolean) {
		const cids = await this.listMissingBlobs();
		let done = 0;
		let failed = 0;
		if (showProgress)
			this.set({ stage: { name: 'copying', step: 'blobs', done, total: cids.length } });
		const queue = [...cids];
		const worker = async () => {
			for (let cid = queue.shift(); cid; cid = queue.shift()) {
				if (!(await this.copyBlob(cid))) failed++;
				done++;
				if (showProgress)
					this.set({ stage: { name: 'copying', step: 'blobs', done, total: cids.length } });
			}
		};
		await Promise.all(Array.from({ length: BLOB_CONCURRENCY }, worker));
		this.set({ missingBlobs: failed });
	}

	/** 1件の画像・動画を移す。混んでいれば待って、ほかの失敗は1回だけやり直す。 */
	private async copyBlob(cid: string): Promise<boolean> {
		const source = this.sourceInfo!;
		for (let attempt = 0; attempt < 4; attempt++) {
			try {
				const blob = await this.xrpc.call<BinaryResponse>(source.pds, 'com.atproto.sync.getBlob', {
					params: { did: source.did, cid },
					binary: true,
				});
				await this.authed(this.destSession!, 'com.atproto.repo.uploadBlob', {
					body: { bytes: blob.bytes, encoding: blob.contentType },
				});
				return true;
			} catch (error) {
				if (error instanceof XrpcError && error.status === 429) {
					await this.sleep(Math.min(error.retryAfterMs ?? 10_000, MAX_RATE_LIMIT_WAIT_MS));
					continue;
				}
				if (error instanceof XrpcError && (error.status === 404 || error.error === 'BlobNotFound'))
					return false;
				if (attempt >= 1) return false;
			}
		}
		return false;
	}

	private async requestPlcCode() {
		await this.authed(
			this.sourceSession!,
			'com.atproto.identity.requestPlcOperationSignature',
			{ body: { json: {} } },
			this.sourceInfo!.pds,
		);
		this.set({ stage: { name: 'plc-code' } });
	}

	/** 移転元の確認コードを送り直す（コードは15分で切れる）。 */
	resendPlcCode(): Promise<void> {
		return this.run(() => this.requestPlcCode());
	}

	/** 4. 移転元のメールの確認コードで、台帳の操作に署名してもらう。まだ提出しない。 */
	submitPlcCode(code: string): Promise<void> {
		return this.run(async () => {
			const credentials = await this.authed<Record<string, unknown>>(
				this.destSession!,
				'com.atproto.identity.getRecommendedDidCredentials',
			);
			const { operation } = await this.authed<{ operation: unknown }>(
				this.sourceSession!,
				'com.atproto.identity.signPlcOperation',
				{ body: { json: { token: code.trim(), ...credentials } } },
				this.sourceInfo!.pds,
			);
			this.signedOperation = operation;
			this.set({ stage: { name: 'confirm' } });
		});
	}

	/** 5. 同意を受けて確定する。失敗したら同じ呼び出しで、失敗した段から続ける（D5）。 */
	finish(): Promise<void> {
		return this.run(async () => {
			const dest = this.destSession!;
			for (const step of FINISH_STEPS) {
				if (this.state.finished[step]) continue;
				this.set({ stage: { name: 'finishing', step } });
				if (step === 'refresh') {
					// D4: 提出の直前に取り直す。提出後は移転元の鍵で署名されたリポジトリを取り込めない。
					const repo = await this.fetchRepo();
					if (repo) {
						this.car = repo;
						await this.authed(dest, 'com.atproto.repo.importRepo', {
							body: { bytes: repo, encoding: 'application/vnd.ipld.car' },
						});
					}
					await this.copyMissingBlobs(false);
				} else if (step === 'submit') {
					await this.authed(dest, 'com.atproto.identity.submitPlcOperation', {
						body: { json: { operation: this.signedOperation } },
					});
				} else if (step === 'activate') {
					await this.authed(dest, 'com.atproto.server.activateAccount', { body: { json: {} } });
				} else {
					// D5: Bluesky では、提出後はログインに使った bsky.social へ送る。
					await this.authed(this.sourceSession!, 'com.atproto.server.deactivateAccount', {
						body: { json: {} },
					});
				}
				this.set({ finished: { ...this.state.finished, [step]: true } });
			}
			this.forgetSecrets();
			this.set({ stage: { name: 'done' } });
		});
	}

	/** 提出の前だけ中止できる。Nagi のサーバーには無効のアカウントが残り、やり直すと続きとして使われる。 */
	cancel() {
		if (!this.canCancel || this.state.busy) return;
		this.forgetSecrets();
		this.set({ stage: { name: 'cancelled' }, error: undefined });
	}

	private forgetSecrets() {
		this.loginInput = undefined;
		this.sourceSession = undefined;
		this.destSession = undefined;
		this.pending = undefined;
		this.car = undefined;
		this.signedOperation = undefined;
	}
}
