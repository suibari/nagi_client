import {
	BrowserOAuthClient,
	isExpectedSessionError,
	OAuthResponseError,
	TokenRefreshError,
	type SessionGetter,
	TokenRevokedError,
	type BrowserOAuthClientOptions,
	type OAuthSession,
} from '@atproto/oauth-client-browser';
import {
	parseSignupCtaPageType,
	type SignupAttribution,
	type SignupCtaPageType,
} from '$lib/analytics/signup-page-type';
import { parseSignupAuthPath, trackSignupEvent, type SignupAuthPath } from '$lib/analytics/umami';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/public';
import { PUBLIC_APPVIEW_URL } from '$env/static/public';
import { createClientAssertionFetch } from './client-assertion';
import { createBrowserClientMetadata, type OAuthDeployment } from './deployment';
import { isTransientOAuthFailure, markOAuthStage, reportOAuthDiagnostic } from './diagnostics';
import { clearRefreshDeferred, markRefreshDeferred, wasRefreshDeferred } from './refresh-retry';
import { trackRefresh } from './refresh-inflight';
import { BLUESKY_ENTRYWAY_URL } from './signup-hosts';

const LEGACY_SIGNUP_STATE = 'nagi-signup';
const AUTH_STATE_PREFIX = 'nagi-auth:';
export type SignupOAuthData = {
	authPath: SignupAuthPath;
	ctaPageType: SignupAttribution;
	legacy?: true;
};

export function createSignupOAuthState(
	authPath: SignupAuthPath,
	pageType?: SignupCtaPageType,
): string {
	return AUTH_STATE_PREFIX + authPath + ':' + (parseSignupCtaPageType(pageType) ?? 'unattributed');
}

export function parseSignupOAuthState(state?: string | null): SignupOAuthData | undefined {
	if (state?.startsWith(AUTH_STATE_PREFIX)) {
		const [path, page, ...extra] = state.slice(AUTH_STATE_PREFIX.length).split(':');
		const authPath = parseSignupAuthPath(path);
		const ctaPageType = page === 'unattributed' ? page : parseSignupCtaPageType(page);
		if (authPath && ctaPageType && !extra.length) return { authPath, ctaPageType };
	} else if (state === LEGACY_SIGNUP_STATE || state?.startsWith(LEGACY_SIGNUP_STATE + ':')) {
		const ctaPageType =
			state === LEGACY_SIGNUP_STATE
				? 'unattributed'
				: parseSignupCtaPageType(state.slice(LEGACY_SIGNUP_STATE.length + 1));
		if (ctaPageType) return { authPath: 'create_account', ctaPageType, legacy: true };
	}
}

/** forget は使用中でないアカウントをこの端末の一覧から外すとき（AUTH-11）。 */
export type SignOutReason = 'manual' | 'data-deletion' | 'forget';

/** replaced は、ログインし直した同じアカウントの古いセッションをライブラリが消すとき。 */
export type SessionEndReason = SignOutReason | 'replaced';

/**
 * 保存したセッションの削除を、計測のどのイベントとして数えるか（SEO-11）。
 * Nagiが理由を登録した取り消しは、手動のログアウトだけを数える。
 */
export function sessionDeletionDiagnostic(
	cause: unknown,
	signOutReason: SessionEndReason | undefined,
): 'sign-out' | 'session-refresh-rejected' | 'session-lost-other' | undefined {
	if (cause instanceof TokenRevokedError && signOutReason) {
		return signOutReason === 'manual' ? 'sign-out' : undefined;
	}
	if (
		cause instanceof TokenRefreshError &&
		cause.cause instanceof OAuthResponseError &&
		cause.cause.status === 400 &&
		cause.cause.error === 'invalid_grant'
	) {
		return 'session-refresh-rejected';
	}
	return 'session-lost-other';
}

/**
 * ライブラリがセッションを消さずに投げた、時間をおけば通る失敗か（AUTH-23）。
 * 消す対象のエラーは、オフラインの間に起きても一時的な失敗として扱わない。
 */
export function isTransientRefreshFailure(error: unknown): boolean {
	return !isExpectedSessionError(error) && isTransientOAuthFailure(error);
}

/**
 * 取り消しを打ち切り付きで待つ。ライブラリの revoke は通信の成否にかかわらず保存したセッションを
 * 消すが、認可サーバーの情報の取得で止まったり、保存分を読む前に失敗したりすると消すところまで
 * 進まない。打ち切ったときと失敗したときは保存分だけを消す。後から revoke が消しに来ても、
 * 保存分はもう無いので計測されない。
 */
export async function revokeOrDropStored(options: {
	revoke: () => Promise<void>;
	dropStored: () => Promise<void>;
	timeoutMs: number;
}): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<'timeout'>((resolve) => {
		timer = setTimeout(() => resolve('timeout'), options.timeoutMs);
	});
	let revoked = false;
	try {
		revoked =
			(await Promise.race([Promise.resolve().then(options.revoke), timedOut])) !== 'timeout';
	} catch {
		// 下で保存分を消す。
	} finally {
		clearTimeout(timer);
	}
	if (!revoked) await options.dropStored();
}

/** 保存したセッションの削除を計測する（SEO-11）。 */
export function reportSessionDeletion(
	sub: string,
	cause: unknown,
	signOutReason: SessionEndReason | undefined,
): void {
	const event = sessionDeletionDiagnostic(cause, signOutReason);
	// 一時的に失敗した更新が実はサーバーに届いていて、使い終えた更新トークンで試し直した場合を見分ける。
	const afterTransient = wasRefreshDeferred(sub);
	clearRefreshDeferred(sub);
	// 削除が成立してから呼ばれるので、保存分は残っていない。
	if (event === 'sign-out') reportOAuthDiagnostic(event, { did: sub, storedSession: false });
	else if (event)
		reportOAuthDiagnostic(event, {
			error: cause,
			did: sub,
			storedSession: false,
			...(event === 'session-refresh-rejected' && afterTransient
				? { failure: 'refresh-rejected-after-transient' as const }
				: {}),
		});
}

/**
 * 期限の近いトークンを使う取得（refresh が false 以外）の成否を通知する（AUTH-23）。
 * ライブラリは一時的な失敗では保存したセッションを残し、そのまま投げる。
 */
export function observeRefreshOutcome(getter: Pick<SessionGetter, 'getSession'>): void {
	const getSession = getter.getSession.bind(getter);
	getter.getSession = async (sub, refresh) => {
		try {
			// 全面遷移の前に完了を待てるよう、更新の可能性がある取得を記録する（AUTH-27）。
			const pending = getSession(sub, refresh);
			const result = await (refresh !== false ? trackRefresh(pending) : pending);
			if (refresh !== false) {
				clearRefreshDeferred(sub);
				emitRefreshOutcome(sub, 'succeeded');
			}
			return result;
		} catch (error) {
			if (refresh !== false && isTransientRefreshFailure(error)) {
				markRefreshDeferred(sub);
				emitRefreshOutcome(sub, 'deferred');
			}
			throw error;
		}
	};
}

/** 保存分の有無を待つ上限。保存領域が返らなくても、起動を止めない。 */
const STORED_SESSION_TIMEOUT_MS = 2_000;

/** 保存したセッションが端末に残っているか。読めなければ null（AUTH-02・SEO-11）。 */
export async function readStoredSession(
	getter: Pick<SessionGetter, 'getStored'>,
	did: string,
	timeoutMs = STORED_SESSION_TIMEOUT_MS,
): Promise<boolean | null> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timedOut = new Promise<null>((resolve) => {
		timer = setTimeout(() => resolve(null), timeoutMs);
	});
	const stored = Promise.resolve()
		.then(() => getter.getStored(did as Parameters<typeof getter.getStored>[0]))
		.then(
			(value) => value !== undefined,
			() => null,
		);
	return Promise.race([stored, timedOut]).finally(() => clearTimeout(timer));
}

type SessionObjectStore = {
	getKey(key: IDBValidKey | IDBKeyRange): Promise<IDBValidKey | undefined>;
	delete(key: IDBValidKey | IDBKeyRange): Promise<undefined>;
};

type BrowserOAuthDatabase = {
	run<Result>(
		storeName: string,
		mode: IDBTransactionMode,
		operation: (store: SessionObjectStore) => Result | Promise<Result>,
	): Promise<Result>;
};

export class NagiOAuthClient extends BrowserOAuthClient {
	private readonly signOuts = new Map<string, { reason: SignOutReason; done: Promise<void> }>();
	private callbacks = 0;
	private readonly replacing = new Set<string>();

	constructor(options: BrowserOAuthClientOptions) {
		super(options);
		this.markStorageFailures();
		this.observeLocalSessionDeletion();
		observeRefreshOutcome(this.sessionGetter);
	}

	signOutSession(session: OAuthSession, reason: SignOutReason): Promise<void> {
		const { did } = session;
		const pending = this.signOuts.get(did);
		if (pending) return pending.done;
		const done = Promise.resolve()
			.then(() => session.signOut())
			.finally(() => this.signOuts.delete(did));
		this.signOuts.set(did, { reason, done });
		return done;
	}

	/** 使用中でないアカウントの保存したセッションを取り消す（AUTH-11）。 */
	forgetSession(did: string, timeoutMs: number): Promise<void> {
		const pending = this.signOuts.get(did);
		if (pending) return pending.done;
		const entry: { reason: SignOutReason; done: Promise<void> } = {
			reason: 'forget',
			done: revokeOrDropStored({
				revoke: () => this.revoke(did),
				dropStored: () =>
					this.sessionGetter.delStored(
						did as Parameters<typeof this.sessionGetter.delStored>[0],
						new TokenRevokedError(did),
					),
				timeoutMs,
			}).finally(() => {
				if (this.signOuts.get(did) === entry) this.signOuts.delete(did);
			}),
		};
		this.signOuts.set(did, entry);
		return entry.done;
	}

	hasStoredSession(did: string): Promise<boolean | null> {
		return readStoredSession(this.sessionGetter, did);
	}

	override async callback(
		...args: Parameters<BrowserOAuthClient['callback']>
	): ReturnType<BrowserOAuthClient['callback']> {
		this.callbacks++;
		try {
			return await super.callback(...args);
		} finally {
			this.callbacks--;
		}
	}

	/** ライブラリは callback の中で、新しいセッションを保存する前に古いものを revoke する（SEO-11）。 */
	override async revoke(sub: string): Promise<void> {
		if (!this.callbacks) return super.revoke(sub);
		this.replacing.add(sub);
		try {
			await super.revoke(sub);
		} finally {
			this.replacing.delete(sub);
		}
	}

	private markStorageFailures(): void {
		const mark = (error: unknown): never => {
			throw markOAuthStage(error, 'storage');
		};
		const database = this['database'] as BrowserOAuthDatabase | undefined;
		if (typeof database?.run === 'function') {
			const run = database.run.bind(database) as BrowserOAuthDatabase['run'];
			database.run = (...args) => run(...args).catch(mark);
		}
		// 保存分の復号（鍵の読み込み）は database.run の外で起きる。
		const { sessionGetter } = this;
		if (typeof sessionGetter.getStored !== 'function') return;
		const getStored = sessionGetter.getStored.bind(sessionGetter);
		sessionGetter.getStored = (...args) => getStored(...args).catch(mark);
	}

	private observeLocalSessionDeletion(): void {
		const database = this['database'] as BrowserOAuthDatabase | undefined;
		if (typeof database?.run !== 'function') return;
		const run = database.run.bind(database) as BrowserOAuthDatabase['run'];
		const delStored = this.sessionGetter.delStored.bind(this.sessionGetter);
		let observeCommit: ((committed: Promise<boolean>) => void) | undefined;

		database.run = (storeName, mode, operation) => {
			const observe = observeCommit;
			if (!observe || storeName !== 'session' || mode !== 'readwrite') {
				return run(storeName, mode, operation);
			}
			let existed = false;
			const transaction = run(storeName, mode, (store) => {
				const deleteKey = store.delete.bind(store);
				store.delete = async (key) => {
					// IndexedDB serializes this check with the delete even without Web Locks.
					let storedKey: Promise<IDBValidKey | undefined> | undefined;
					try {
						storedKey = store.getKey(key).catch(() => undefined);
					} catch {
						// A failed probe must still allow the SDK's delete request.
					}
					const deleted = await deleteKey(key);
					existed = (await storedKey) !== undefined;
					return deleted;
				};
				return operation(store);
			});
			observe(
				transaction.then(
					() => existed,
					() => false,
				),
			);
			return transaction;
		};

		this.sessionGetter.delStored = async (sub, cause) => {
			let committed: Promise<boolean> | undefined;
			let deletion: Promise<void>;
			// The SDK opens its deletion transaction before yielding from delStored.
			observeCommit = (result) => (committed = result);
			try {
				deletion = delStored(sub, cause);
			} finally {
				observeCommit = undefined;
			}
			try {
				await deletion;
			} finally {
				if (committed && (await committed)) {
					try {
						this.reportSessionDeletion(sub, cause);
					} catch {
						// Analytics must preserve the SDK's deletion result.
					}
				}
			}
		};
	}

	private reportSessionDeletion(sub: string, cause: unknown): void {
		reportSessionDeletion(
			sub,
			cause,
			this.signOuts.get(sub)?.reason ?? (this.replacing.has(sub) ? 'replaced' : undefined),
		);
	}

	override async authorize(...args: Parameters<BrowserOAuthClient['authorize']>): Promise<URL> {
		const url = await super.authorize(...args);
		// signInRedirect はこの戻り値で遷移し、戻る操作時の中断も SDK が扱う。
		const signup = parseSignupOAuthState(args[1]?.state);
		if (signup && !signup.legacy) {
			trackSignupEvent('signup_oauth_start', '/login', signup.ctaPageType, signup.authPath);
		}
		return url;
	}
}

/** クロスポスト対象コレクション。付与判定の前方一致にも使う。 */
export const CROSSPOST_COLLECTION_SCOPE = 'repo:app.bsky.feed.post';
// action 未指定は create/update/delete 全許可になるため、update を除く（BSKY-06）。
export const CROSSPOST_SCOPE = `${CROSSPOST_COLLECTION_SCOPE}?action=create&action=delete`;
/**
 * Bluesky 投稿への操作（BSKY-08〜14）。付け外しだけで update は使わない。
 * 真実源は nagi-lexicon の NAGI_BLUESKY_INTERACTION_SCOPES。
 */
export const BLUESKY_INTERACTION_REPO_SCOPES = [
	'app.bsky.feed.like',
	'app.bsky.feed.repost',
	'app.bsky.feed.threadgate',
	'app.bsky.feed.postgate',
].map((collection) => `repo:${collection}?action=create&action=delete`);
export const BLUESKY_INTERACTION_RPC_SCOPES = [
	// いいね・リポストの通知で、対象の投稿の本文とラベルを引く。
	'rpc:app.bsky.feed.getPosts',
	'rpc:app.bsky.notification.listNotifications',
	'rpc:app.bsky.notification.getUnreadCount',
	'rpc:app.bsky.notification.updateSeen',
	'rpc:app.bsky.graph.muteActor',
	'rpc:app.bsky.graph.unmuteActor',
	'rpc:app.bsky.graph.muteThread',
	'rpc:app.bsky.graph.unmuteThread',
	'rpc:app.bsky.bookmark.createBookmark',
	'rpc:app.bsky.bookmark.deleteBookmark',
	'rpc:app.bsky.bookmark.getBookmarks',
	'rpc:com.atproto.moderation.createReport',
];
// 閲覧と同じく、bare aud で照合する旧 PDS のため wildcard にする。
export const BLUESKY_INTERACTION_SCOPES = [
	...BLUESKY_INTERACTION_REPO_SCOPES,
	...BLUESKY_INTERACTION_RPC_SCOPES.map((scope) => `${scope}?aud=*`),
];
export const BLUEMOJI_SCOPE = 'repo:blue.moji.collection.item';
// Bluesky のカスタムフィードをタブで読むための権限。クロスポストと同じオプトインでまとめて要求する
// （同意の導線を増やさない）。PDS へ atproto-proxy 付きで投げるので aud は Bluesky AppView だが、
// bare aud で照合する旧 PDS のため既存の rpc と同じく wildcard にする。
// 真実源は nagi-lexicon の NAGI_BLUESKY_VIEW_SCOPES。
export const BLUESKY_VIEW_RPC_SCOPES = [
	'rpc:app.bsky.feed.getFeed',
	// PDS は getFeed の代理リクエストで getFeedSkeleton 用の service auth を発行する
	// （AppView がそのトークンをフィードジェネレータへ回すため）。これが無いと getFeed が通らない。
	'rpc:app.bsky.feed.getFeedSkeleton',
	'rpc:app.bsky.feed.getTimeline',
	'rpc:app.bsky.feed.getFeedGenerators',
	'rpc:app.bsky.actor.getPreferences',
	'rpc:app.bsky.labeler.getServices',
	'rpc:app.bsky.feed.getLikes',
	'rpc:app.bsky.feed.getPostThread',
];
export const BLUESKY_VIEW_SCOPES = BLUESKY_VIEW_RPC_SCOPES.map((scope) => `${scope}?aud=*`);
// standard.site（長文記事の共通 lexicon）へブログの正本を保存するコレクション。
// 記事は作成だけでなく編集(putRecord)・削除も Nagi の投稿に追従させるため、
// crosspost と違って action は絞らない。
// site.standard.authFull という permission set も公開されているが、
// subscription / recommend まで含む過剰な束なので採らない。
export const STANDARD_SITE_COLLECTION_SCOPES = [
	'repo:site.standard.publication',
	'repo:site.standard.document',
];
// TriLinesAt の3行日記。作成・編集・削除するので action は絞らない。
// 別 namespace なので permission set に入れられない。真実源は nagi-lexicon の NAGI_TRILINES_SCOPE。
export const TRILINES_COLLECTION_SCOPE = 'repo:com.suibari.trilinesat.diary';
// botたんラジオの公開。permission set にも入れたが、古いキャッシュでも再認可で取れるよう明示する。
export const RADIO_COLLECTION_SCOPE = 'repo:com.suibari.nagi.radio';
// えもじずかんのコメント（AUTH-03・EMOJI-20）。permission set にも入れたが、古いキャッシュでも再認可で取れるよう明示する。
export const EMOJI_COMMENT_COLLECTION_SCOPE = 'repo:com.suibari.nagi.emojiExplanationComment';
// Nagi namespace の repo/rpc 権限は permission set に集約し、公開済み lexicon を真実源にする。
// 定義: bsky-affirmative-bot/packages/nagi-lexicon/lexicons/com/suibari/nagi/appviewAccess.json
// blob と別 namespace の Bluemoji repo 権限は permission set に入れられないため直接スコープで残す。
// rpc aud は permission set 側で "aud":"*" にハードコード（旧 PDS の bare-aud 照合対応, cf. Skyblur）。
// そのため include に aud パラメータは付けない。真実源は nagi-lexicon の NAGI_OAUTH_SCOPE。
const baseScopes = [
	'atproto',
	'blob:image/*',
	'include:com.suibari.nagi.appviewAccess',
	// 新機能の権限は permission set の古いキャッシュでも再認可で取得できるよう明示する。
	'rpc:com.suibari.nagi.getZenkatsu?aud=*',
	// ブログ一覧はログイン中だけミュートで絞った本人向けの一覧を取る。
	'rpc:com.suibari.nagi.listIndexableBlogs?aud=*',
	'repo:com.suibari.nagi.zenkatsu',
	// カードニュースは未認証でも読めるが、自分のリアクションを見分けるのに認証が要る。
	'rpc:com.suibari.nagi.getCardNews?aud=*',
	'rpc:com.suibari.nagi.getRadioTrack?aud=*',
	'rpc:com.suibari.nagi.getRadioHistory?aud=*',
	'rpc:com.suibari.nagi.markRadioSeen?aud=*',
	'rpc:com.suibari.nagi.createReport?aud=*',
	// リアクションの通報で送り手の全件を選ぶ（API-16）。
	'rpc:com.suibari.nagi.getReactionSenders?aud=*',
	// アドカレはログイン中だけミュートした相手のカードを伏せた結果を取る（SEASON-03）。
	'rpc:com.suibari.nagi.getAdventCalendar?aud=*',
	'rpc:com.suibari.nagi.setPostMood?aud=*',
	// Blueskyからの引き継ぎ（PROFILE-11・PROFILE-12）。permission set にも入っている。
	'rpc:com.suibari.nagi.getBlueskyMoodImport?aud=*',
	'rpc:com.suibari.nagi.startBlueskyMoodImport?aud=*',
	'rpc:com.suibari.nagi.cancelBlueskyMoodImport?aud=*',
	'rpc:com.suibari.nagi.deleteBlueskyMoodImport?aud=*',
	// フォローの取り込みの照会（API-24）。AppView・permission set への追加待ち。
	'rpc:com.suibari.nagi.getProfiles?aud=*',
	'repo:com.suibari.nagi.cardGet',
	RADIO_COLLECTION_SCOPE,
	EMOJI_COMMENT_COLLECTION_SCOPE,
	'rpc:com.suibari.nagi.getEmojiComments?aud=*',
	// ふりかえり（SEASON-04〜07）と初凪（SEASON-08〜12）。
	'rpc:com.suibari.nagi.getWrapped?aud=*',
	'rpc:com.suibari.nagi.putWrappedShare?aud=*',
	'rpc:com.suibari.nagi.getOmikujiBoard?aud=*',
	'rpc:com.suibari.nagi.getOmikuji?aud=*',
	'rpc:com.suibari.nagi.drawOmikuji?aud=*',
	'rpc:com.suibari.nagi.tieOmikuji?aud=*',
	'repo:com.suibari.nagi.omikuji',
	// 動画は video.bsky.app に変換を任せる。PDS から service auth を取るための権限で、
	// どちらも Nagi namespace ではないので permission set に入れられない。
	// 真実源は nagi-lexicon の NAGI_VIDEO_SCOPES。
	'rpc:com.atproto.repo.uploadBlob?aud=*',
	'rpc:app.bsky.video.getUploadLimits?aud=*',
	BLUEMOJI_SCOPE,
	...STANDARD_SITE_COLLECTION_SCOPES,
	TRILINES_COLLECTION_SCOPE,
	'rpc:com.suibari.nagi.generateTrilinesAssist?aud=*',
	// リアクションのおすすめ絵文字（EMOJI-15）。permission set にも入っている。
	'rpc:com.suibari.nagi.suggestEmojis?aud=*',
	// おるすばんbotたん（FEED-33・API-49）。permission set に無く取得が権限不足で
	// 失敗していたため、個別に明示する（#566）。
	'rpc:com.suibari.nagi.getHomeDigest?aud=*',
	'rpc:com.suibari.nagi.ackHomeDigest?aud=*',
];
/**
 * 非公開データの space（AUTH-09）。移行を選んだ人と、保存先がすでに自分の PDS の人にだけ要求する。
 * manage=create は space の作成に要る。collection は付けない（PDS がトークンの発行時に、
 * space type の宣言 com.suibari.nagi.private の collections へ展開する）。
 * 真実源は nagi-lexicon の NAGI_PRIVATE_SPACE_SCOPE。
 */
export const PRIVATE_SPACE_SCOPE_NAME = 'space:com.suibari.nagi.private';
export const PRIVATE_SPACE_SCOPE = `${PRIVATE_SPACE_SCOPE_NAME}?manage=create`;
/** standardSite は旧呼び出し元との互換用。standard.site 権限は常に base に含む。 */
export type ScopeOptIns = { crosspost?: boolean; standardSite?: boolean; privateSpace?: boolean };

/**
 * オプトインの組み合わせからスコープ文字列を組み立てる。
 * 有効化済みのものを落とすと黙って機能が止まるので、呼び出し側は
 * 「今付与されているもの + 今回追加するもの」を渡すこと（cf. lib/optin/scope-optin.ts）。
 */
export function buildScope(optIns: ScopeOptIns = {}): string {
	const scopes = [...baseScopes];
	if (optIns.crosspost)
		scopes.push(CROSSPOST_SCOPE, ...BLUESKY_VIEW_SCOPES, ...BLUESKY_INTERACTION_SCOPES);
	if (optIns.privateSpace) scopes.push(PRIVATE_SPACE_SCOPE);
	return scopes.join(' ');
}

// standard.site は必須、Bluesky 連携（クロスポスト・閲覧・操作）だけがオプトイン。
export const BASE_SCOPE = buildScope();
export const FULL_SCOPE = buildScope({ crosspost: true, standardSite: true, privateSpace: true });
const scope = FULL_SCOPE;

let oauthClient: NagiOAuthClient | undefined;
type SessionDeletedHandler = (sub: string, cause: unknown) => void;
const sessionDeletedHandlers = new Set<SessionDeletedHandler>();
type RefreshOutcomeHandler = (sub: string, outcome: 'succeeded' | 'deferred') => void;
const refreshOutcomeHandlers = new Set<RefreshOutcomeHandler>();

/** トークンの更新が一時的に失敗した・使えるトークンを得たことを受け取る（AUTH-23）。 */
export function onOAuthRefreshOutcome(handler: RefreshOutcomeHandler): () => void {
	refreshOutcomeHandlers.add(handler);
	return () => refreshOutcomeHandlers.delete(handler);
}

function emitRefreshOutcome(sub: string, outcome: 'succeeded' | 'deferred'): void {
	for (const handler of refreshOutcomeHandlers) {
		try {
			handler(sub, outcome);
		} catch {
			// 受け手の失敗で、ライブラリの取得の結果を変えない。
		}
	}
}

export function onOAuthSessionDeleted(handler: SessionDeletedHandler): () => void {
	sessionDeletedHandlers.add(handler);
	return () => sessionDeletedHandlers.delete(handler);
}

/**
 * BrowserOAuthClient は生成時に IndexedDB を開くため、プリレンダリング中には生成しない。
 * 公開ページを静的HTMLにしつつ、ブラウザでは従来どおり単一のクライアントを共有する。
 */
export function getOAuthClient(): NagiOAuthClient {
	if (typeof location === 'undefined') {
		throw new Error('OAuth client is only available in the browser');
	}
	if (oauthClient) return oauthClient;

	const origin = location.origin;
	const localDevelopment =
		location.protocol === 'http:' &&
		['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
	// 開発サーバーを Tailscale Serve などの HTTPS（crypto.subtle が要る）で開いたときは、
	// 本番の origin へ飛ばさずに /dev のページを見られるようにする。dev は本番ビルドで false に畳まれる。
	if (!localDevelopment && !dev && origin !== __NAGI_OAUTH_DEPLOYMENT__.clientOrigin) {
		location.replace(
			`${__NAGI_OAUTH_DEPLOYMENT__.clientOrigin}${location.pathname}${location.search}${location.hash}`,
		);
		throw new Error('Moving to the canonical OAuth origin');
	}

	oauthClient = new NagiOAuthClient({
		onSessionDeleted: (sub, cause) => {
			for (const handler of sessionDeletedHandlers) handler(sub, cause);
		},
		// 本番だけでなく preview(develop) でもサインインできるよう、client metadata は
		// デプロイ先から組み立てる。ローカル開発だけは loopback client を使う。
		clientMetadata: !localDevelopment
			? createBrowserClientMetadata(__NAGI_OAUTH_DEPLOYMENT__, scope)
			: {
					client_id: `http://localhost?redirect_uri=${encodeURIComponent(`${origin}/oauth/callback`)}&scope=${encodeURIComponent(scope)}`,
					client_name: 'Nagi (local development)',
					client_uri: origin,
					redirect_uris: [`${origin}/oauth/callback`],
					grant_types: ['authorization_code', 'refresh_token'],
					response_types: ['code'],
					scope,
					token_endpoint_auth_method: 'none',
					application_type: 'native',
					dpop_bound_access_tokens: true,
				},
		handleResolver: BLUESKY_ENTRYWAY_URL,
		...(!localDevelopment ? confidentialClientOptions(__NAGI_OAUTH_DEPLOYMENT__) : {}),
		...localNetworkOptions(localDevelopment),
	});
	return oauthClient;
}

/** AppView の署名の口（API-49）。検証のときだけ PUBLIC_OAUTH_CLIENT_ASSERTION_URL で差し替える。 */
export function clientAssertionUrl(
	appviewUrl: string | undefined,
	override: string | undefined,
): string {
	return (
		override?.trim() ||
		`${(appviewUrl || 'http://localhost:3002').replace(/\/+$/, '')}/api/oauth/client-assertion`
	);
}

/** AUTH-24: 公開鍵を設定したデプロイだけ、認可サーバーへの要求に署名を足す。 */
function confidentialClientOptions(deployment: OAuthDeployment) {
	if (!deployment.clientJwks) return {};
	return {
		fetch: createClientAssertionFetch({
			clientId: deployment.clientId,
			assertionUrl: clientAssertionUrl(PUBLIC_APPVIEW_URL, env.PUBLIC_OAUTH_CLIENT_ASSERTION_URL),
		}),
	};
}

/**
 * 開発専用: ローカルの PLC と PDS（@atproto/dev-env）へログインする。Spaces の通し確認のように、
 * 本番の PDS がまだ持たない機能を試すときに使う。PUBLIC_DEV_PLC_URL を設定したローカル開発だけで効く。
 */
function localNetworkOptions(localDevelopment: boolean) {
	if (!dev || !localDevelopment || !env.PUBLIC_DEV_PLC_URL) return {};
	return {
		plcDirectoryUrl: env.PUBLIC_DEV_PLC_URL,
		handleResolver: env.PUBLIC_DEV_PDS_URL || BLUESKY_ENTRYWAY_URL,
		allowHttp: true,
	};
}
