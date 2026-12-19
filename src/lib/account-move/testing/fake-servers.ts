/**
 * テスト専用。移転元（bsky.social と Bluesky のホスト）、台帳、Nagi のサーバーを1つの fetch で真似る。
 * 単体テストと E2E の両方から使うので、$lib を import しない。
 */

export const SOURCE_DID = 'did:plc:movein1234567890abcdefgh';
export const SOURCE_HANDLE = 'alice.bsky.social';
export const SOURCE_PASSWORD = 'source-password-1';
export const SOURCE_PDS = 'https://shimeji.us-east.host.bsky.network';
export const ENTRYWAY = 'https://bsky.social';
export const NAGI_PDS = 'https://pds.nagi.nexus';
export const NAGI_EMAIL_CODE = 'NAGI-EMAIL-CODE';
export const PLC_CODE = 'PLC-CODE';
export const SOURCE_2FA_CODE = '2FA-CODE';

export type FakeCall = { host: string; nsid: string; body?: string; auth?: string };

export type FakeOptions = {
	requireSource2fa?: boolean;
	appPassword?: string;
	repoBytes?: number;
	blobs?: string[];
	/** 取ってこられない画像・動画。 */
	brokenBlobs?: string[];
	destinationActive?: boolean;
	inviteCodeRequired?: boolean;
	/** 指定した XRPC を1回だけ 500 で失敗させる。 */
	failOnce?: string[];
	/** 応答を遅らせる（スクリーンショット用に進み具合を見せる）。 */
	delayMs?: number;
};

function jwt(payload: Record<string, unknown>): string {
	const encode = (value: unknown) =>
		btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	return `${encode({ alg: 'none' })}.${encode(payload)}.sig`;
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

const error = (status: number, name: string, message = name) =>
	json({ error: name, message }, status);

export class FakeServers {
	readonly calls: FakeCall[] = [];
	readonly options: FakeOptions;
	private missing: Set<string>;
	private failOnce: Set<string>;
	destinationCreated = false;
	destinationActive: boolean;
	emailVerified = false;
	imports = 0;
	plcSubmitted = false;
	sourceDeactivated = false;
	signedWith?: Record<string, unknown>;
	preferences?: unknown;

	constructor(options: FakeOptions = {}) {
		this.options = options;
		this.missing = new Set();
		this.failOnce = new Set(options.failOnce ?? []);
		this.destinationActive = options.destinationActive ?? false;
	}

	/** fetch と同じ形で呼べる。 */
	fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
		if (this.options.delayMs) await new Promise((r) => setTimeout(r, this.options.delayMs));
		const url = new URL(input);
		const body = typeof init.body === 'string' ? init.body : undefined;
		const headers = new Headers(init.headers);
		if (url.origin === 'https://plc.directory') {
			this.calls.push({ host: url.origin, nsid: 'plc' });
			return json({
				id: SOURCE_DID,
				service: [
					{
						id: '#atproto_pds',
						type: 'AtprotoPersonalDataServer',
						serviceEndpoint: this.plcSubmitted ? NAGI_PDS : SOURCE_PDS,
					},
				],
			});
		}
		const nsid = url.pathname.replace(/^\/xrpc\//, '');
		this.calls.push({
			host: url.origin,
			nsid,
			body,
			auth: headers.get('authorization') ?? undefined,
		});
		if (this.failOnce.delete(nsid)) return error(500, 'InternalServerError');
		const parsed = body ? (JSON.parse(body) as Record<string, unknown>) : {};
		if (url.origin === ENTRYWAY) return this.entryway(nsid, parsed);
		if (url.origin === SOURCE_PDS) return this.sourcePds(nsid, url, parsed);
		if (url.origin === NAGI_PDS) return this.nagi(nsid, url, parsed, init);
		return error(404, 'NotFound');
	};

	private entryway(nsid: string, body: Record<string, unknown>): Response {
		if (nsid === 'com.atproto.server.createSession') {
			if (body.identifier !== SOURCE_HANDLE && body.identifier !== SOURCE_DID)
				return error(401, 'AuthenticationRequired', 'Invalid identifier or password');
			const appPassword = this.options.appPassword && body.password === this.options.appPassword;
			if (!appPassword && body.password !== SOURCE_PASSWORD)
				return error(401, 'AuthenticationRequired', 'Invalid identifier or password');
			if (this.options.requireSource2fa && body.authFactorToken !== SOURCE_2FA_CODE)
				return error(401, 'AuthFactorTokenRequired', 'A sign in code has been sent');
			return json({
				did: SOURCE_DID,
				handle: SOURCE_HANDLE,
				accessJwt: jwt({
					scope: appPassword ? 'com.atproto.appPass' : 'com.atproto.access',
					sub: SOURCE_DID,
				}),
				refreshJwt: 'source-refresh',
			});
		}
		if (nsid === 'com.atproto.server.deactivateAccount') {
			this.sourceDeactivated = true;
			return json({});
		}
		return error(404, 'MethodNotImplemented');
	}

	private sourcePds(nsid: string, url: URL, body: Record<string, unknown>): Response {
		switch (nsid) {
			case 'com.atproto.sync.getRepo':
				return new Response(new Uint8Array(this.options.repoBytes ?? 1024), {
					headers: { 'content-type': 'application/vnd.ipld.car' },
				});
			case 'com.atproto.sync.getBlob': {
				const cid = url.searchParams.get('cid') ?? '';
				if (this.options.brokenBlobs?.includes(cid)) return error(404, 'BlobNotFound');
				return new Response(new Uint8Array([1, 2, 3]), {
					headers: { 'content-type': 'image/jpeg' },
				});
			}
			case 'com.atproto.server.getServiceAuth':
				return json({ token: 'service-auth-token' });
			case 'app.bsky.actor.getPreferences':
				return json({
					preferences: [{ $type: 'app.bsky.actor.defs#adultContentPref', enabled: false }],
				});
			case 'com.atproto.identity.requestPlcOperationSignature':
				return json({});
			case 'com.atproto.identity.signPlcOperation':
				if (body.token !== PLC_CODE) return error(400, 'InvalidToken', 'Token is invalid');
				this.signedWith = body;
				return json({ operation: { type: 'plc_operation', sig: 'signed' } });
		}
		return error(404, 'MethodNotImplemented');
	}

	private nagi(nsid: string, url: URL, body: Record<string, unknown>, init: RequestInit): Response {
		switch (nsid) {
			case 'com.atproto.identity.resolveHandle':
				return url.searchParams.get('handle') === SOURCE_HANDLE
					? json({ did: SOURCE_DID })
					: error(400, 'InvalidRequest', 'Unable to resolve handle');
			case 'com.atproto.server.describeServer':
				return json({
					did: 'did:web:pds.nagi.nexus',
					availableUserDomains: ['.nagi.nexus'],
					inviteCodeRequired: this.options.inviteCodeRequired ?? false,
				});
			case 'com.atproto.repo.describeRepo':
				return this.destinationActive
					? json({ did: SOURCE_DID, handle: 'alice.nagi.nexus' })
					: error(400, this.destinationCreated ? 'RepoDeactivated' : 'RepoNotFound');
			case 'com.atproto.server.createAccount':
				if (body.did !== SOURCE_DID) return error(400, 'InvalidDid');
				if (this.options.inviteCodeRequired && !body.inviteCode)
					return error(400, 'InviteCodeRequired');
				this.destinationCreated = true;
				return json({
					did: SOURCE_DID,
					handle: body.handle,
					accessJwt: 'dest-access',
					refreshJwt: 'dest-refresh',
					verificationRequired: true,
				});
			case '_account.verifyToken':
				if (body.token !== NAGI_EMAIL_CODE) return error(400, 'InvalidToken');
				this.emailVerified = true;
				return json({ success: true, did: SOURCE_DID, purpose: 'migration', channel: 'email' });
			case 'com.atproto.repo.importRepo':
				this.imports++;
				if (this.imports === 1)
					this.missing = new Set([
						...(this.options.blobs ?? ['bafyblob1', 'bafyblob2', 'bafyblob3']),
						...(this.options.brokenBlobs ?? []),
					]);
				return json({});
			case 'com.atproto.repo.listMissingBlobs': {
				const cursor = url.searchParams.get('cursor');
				return json(
					cursor
						? { blobs: [] }
						: {
								blobs: [...this.missing].map((cid) => ({ cid, recordUri: 'at://x' })),
								cursor: 'end',
							},
				);
			}
			case 'com.atproto.repo.uploadBlob': {
				// 内容から CID を求める代わりに、残りの先頭を埋めたことにする。
				const next = [...this.missing].find((cid) => !this.options.brokenBlobs?.includes(cid));
				if (next) this.missing.delete(next);
				void init;
				return json({ blob: { ref: { $link: next }, mimeType: 'image/jpeg', size: 3 } });
			}
			case 'app.bsky.actor.putPreferences':
				this.preferences = body.preferences;
				return json({});
			case 'com.atproto.identity.getRecommendedDidCredentials':
				return json({
					rotationKeys: ['did:key:nagi-rotation'],
					alsoKnownAs: ['at://alice.nagi.nexus'],
					verificationMethods: { atproto: 'did:key:nagi-signing' },
					services: { atproto_pds: { type: 'AtprotoPersonalDataServer', endpoint: NAGI_PDS } },
				});
			case 'com.atproto.identity.submitPlcOperation':
				this.plcSubmitted = true;
				return json({});
			case 'com.atproto.server.activateAccount':
				this.destinationActive = true;
				return json({});
		}
		return error(404, 'MethodNotImplemented');
	}

	/** その秘密が送られた先の origin。 */
	hostsReceiving(secret: string): string[] {
		return [...new Set(this.calls.filter((c) => c.body?.includes(secret)).map((c) => c.host))];
	}
}
