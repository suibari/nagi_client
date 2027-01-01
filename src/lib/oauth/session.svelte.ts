import { writable, get } from 'svelte/store';
import type { SignupCtaPageType } from '$lib/analytics/signup-page-type';
import { trackSignupEvent, type SignupAuthPath } from '$lib/analytics/umami';
import type { BrowserOAuthClient } from '@atproto/oauth-client-browser';
import {
	buildScope,
	getOAuthClient,
	onOAuthRefreshOutcome,
	onOAuthSessionDeleted,
	createSignupOAuthState,
	parseSignupOAuthState,
	type NagiOAuthClient,
	type ScopeOptIns,
	type SignOutReason,
	type SignupOAuthData,
} from './client';
import { normalizeHandle } from '$lib/atproto/handle';
import { signupHostUrl, type SignupHost } from './signup-hosts';
import { rememberedPrivateSpaceAccounts } from '$lib/private-space/remembered';
import { registeredAccounts } from './accounts.svelte';
import { sessionExpiry } from './session-expiry.svelte';
import { createRefreshRetry } from './refresh-retry';
import { waitForRefreshIdle } from './refresh-inflight';
import { i18n, m } from '$lib/i18n/i18n.svelte';
import { describeFailure, type ErrorText } from '$lib/errors/failure-message';
import { hasAuthFailure } from '$lib/errors/failure-kind';
import { serverForUrl, type FailureServer } from '$lib/errors/failure-server';
import {
	forgetOAuthAuthorization,
	isTransientOAuthFailure,
	rememberOAuthAuthorization,
	rememberOAuthSuccess,
	reportOAuthDiagnostic,
	requestPersistentOAuthStorage,
} from './diagnostics';
import {
	canRetryRestore,
	isRetryableRestoreFailure,
	RestoreTimeoutError,
	retryRestore,
	retryRestoreNow,
	restoreWaitingState,
	singleFlightRestore,
	withRestoreTimeout,
	type RestoreWaiting,
} from './restore-retry';
export type OAuthSession = Awaited<ReturnType<BrowserOAuthClient['restore']>>;
export const session = writable<OAuthSession | null>(null);
export const oauthReady = writable(false);
export const oauthError = writable<ErrorText | null>(null);
/** 起動時の復元をやり直している間の理由（AUTH-02）。 */
export const restoreWaiting = writable<RestoreWaiting | null>(null);
const OAUTH_RETURN_TO_KEY = 'nagi.oauth.return-to';
const OAUTH_DID_KEY = 'nagi.did';
const sessionReadyListeners = new Set<(value: OAuthSession) => void>();
const manualSignOutListeners = new Set<(did: string) => void>();
const signupCallbacks = new WeakMap<OAuthSession, SignupOAuthData>();
const privateSpaceMigrationCallbacks = new WeakSet<OAuthSession>();
const privateSpaceMigrationState = (did: string) => `nagi-private-space-migration:${did}`;

export function consumePrivateSpaceMigrationCallback(value: OAuthSession): boolean {
	return privateSpaceMigrationCallbacks.delete(value);
}

export function consumeSignupCallback(value: OAuthSession): SignupOAuthData | undefined {
	const signup = signupCallbacks.get(value);
	signupCallbacks.delete(value);
	return signup;
}

export function onOAuthSessionReady(listener: (value: OAuthSession) => void): () => void {
	sessionReadyListeners.add(listener);
	return () => sessionReadyListeners.delete(listener);
}

/**
 * 自分でログアウトしたときだけ知らせる。失効など意図しないセッション削除
 * （onOAuthSessionDeleted）では呼ばない。本人向けの表示を捨てるか保持するかの
 * 区別に使う（FEED-33）。
 */
export function onManualSignOut(listener: (did: string) => void): () => void {
	manualSignOutListeners.add(listener);
	return () => manualSignOutListeners.delete(listener);
}

// AUTH-23。更新が一時的に失敗したら、使っているセッションの更新を間をおいて試し直す。
const refreshRetry = createRefreshRetry(async () => {
	await get(session)?.getTokenInfo('auto');
});

// アカウントが替わったら、前のアカウントの再試行を持ち越さない。
session.subscribe(() => refreshRetry.reset());

onOAuthRefreshOutcome((sub, outcome) => {
	if (get(session)?.did !== sub) return;
	if (outcome === 'deferred') refreshRetry.schedule();
	else refreshRetry.reset();
});

if (typeof window !== 'undefined') {
	window.addEventListener('online', () => refreshRetry.retryNow());
}

onOAuthSessionDeleted((sub) => {
	if (get(session)?.did === sub) session.set(null);
	try {
		if (localStorage.getItem(OAUTH_DID_KEY) === sub) localStorage.removeItem(OAUTH_DID_KEY);
	} catch {
		// session store側の削除は完了しているのでmarker削除失敗は無視する。
	}
});

/** アカウントごとの PDS の URL。PDS の 5xx はエラーに宛先が残らないので、名指しに使う（UI-24）。 */
const pdsUrls = new Map<string, string>();

function rememberPdsUrl(value: OAuthSession): void {
	// 差し替えたセッション（E2E・単体テスト）は getTokenInfo や aud を持たないことがある。
	if (typeof value.getTokenInfo !== 'function') return;
	Promise.resolve()
		.then(() => value.getTokenInfo(false))
		.then((info) => {
			if (typeof info?.aud === 'string') pdsUrls.set(value.did, info.aud);
		})
		.catch(() => {
			// 名指しできないだけで、操作は続けられる。
		});
}

session.subscribe((value) => {
	if (value && !pdsUrls.has(value.did)) rememberPdsUrl(value);
});

/** ログイン中のアカウントの PDS。失敗の文言で接続先として名指しする（UI-24）。 */
export function userPdsServer(): FailureServer | null {
	const url = pdsUrls.get(get(session)?.did ?? '');
	return url ? serverForUrl(url) : null;
}

function rememberSession(value: OAuthSession): void {
	// 通常のstore購読者が通信を始める前に、優先取得を起動する（NOTIFY-06）。
	for (const listener of sessionReadyListeners) {
		try {
			listener(value);
		} catch (error) {
			console.warn('OAuth session ready listener failed:', error);
		}
	}
	session.set(value);
	oauthError.set(null);
	sessionExpiry.clearExpired();
	registeredAccounts.remember({ did: value.did });
	try {
		localStorage.setItem(OAUTH_DID_KEY, value.did);
	} catch {
		// IndexedDB側のOAuth sessionが真実源。markerは一時障害からの復元補助にすぎない。
	}
	rememberOAuthSuccess();
	void requestPersistentOAuthStorage();
}

/**
 * 直近までサインインしていた形跡があるか。
 *
 * 真実源は IndexedDB の OAuth セッションだが、その復元は非同期で、終わるまで
 * `$session` は null のまま。プリレンダした HTML は常に未ログイン向けの内容なので、
 * 復元を待つと戻ってきた利用者に一瞬それが見えてしまう。この目印は同期的に読めるので、
 * ハイドレーション最初の描画から正しい側を出せる。
 *
 * **判定にしか使わないこと。** サインアウトや別端末では外れるし、認可の根拠にはならない。
 */
export function hadRecentSession(): boolean {
	try {
		return Boolean(localStorage.getItem(OAUTH_DID_KEY));
	} catch {
		// SSR（localStorage が無い）と、ストレージを塞いだブラウザ。どちらも未ログイン扱いでよい。
		return false;
	}
}

export function setOAuthReturnTo(path: string): void {
	if (typeof window === 'undefined' || !path.startsWith('/') || path.startsWith('//')) return;
	try {
		localStorage.setItem(OAUTH_RETURN_TO_KEY, path);
	} catch {
		// 戻り先を保存できなくてもOAuth自体は続行できる。
	}
}

export function consumeOAuthReturnTo(): string | null {
	if (typeof window === 'undefined') return null;
	try {
		const path = localStorage.getItem(OAUTH_RETURN_TO_KEY);
		localStorage.removeItem(OAUTH_RETURN_TO_KEY);
		return path?.startsWith('/') && !path.startsWith('//') ? path : null;
	} catch {
		return null;
	}
}

/** ライブラリの起動時の処理（認可からの戻り、または最後に使ったアカウントの復元）。 */
async function startupSession(oauthClient: BrowserOAuthClient): Promise<OAuthSession | undefined> {
	const result = await oauthClient.init();
	if (result?.session) {
		const signup = parseSignupOAuthState(result.state);
		if (signup) signupCallbacks.set(result.session, signup);
		if (result.state === privateSpaceMigrationState(result.session.did))
			privateSpaceMigrationCallbacks.add(result.session);
		rememberOAuthAuthorization(result.session.did);
		if (signup && !signup.legacy) {
			trackSignupEvent(
				'signup_oauth_success',
				'/oauth/callback',
				signup.ctaPageType,
				signup.authPath,
			);
		}
		return result.session;
	}
	const did = localStorage.getItem(OAUTH_DID_KEY);
	return did ? await oauthClient.restore(did) : undefined;
}

export async function initOAuth() {
	let oauthClient: NagiOAuthClient | undefined;
	const callback = globalThis.location?.pathname.startsWith('/oauth/callback') ?? false;
	let storedDid: string | null = null;
	try {
		storedDid = localStorage.getItem(OAUTH_DID_KEY);
	} catch {
		// AUTH-02
	}
	let startup: Promise<OAuthSession | undefined> | undefined;
	try {
		oauthClient = getOAuthClient();
		startup = startupSession(oauthClient);
		// AUTH-02: 返らない復元を黙って待ち続けない。認可から戻ったときと目印が無いときは、やり直す先が無いので打ち切らない。
		const restored = await (storedDid && !callback ? withRestoreTimeout(startup) : startup);
		if (restored) rememberSession(restored);
	} catch (e) {
		// public clientのrefresh中に通信だけが落ちた場合、ライブラリ内部の「最後に使ったsub」
		// markerは外れることがある。Nagi側markerから期限切れtokenを許容してsession objectを
		// 復元し、次のAPI呼び出し/online復帰でrefreshを再試行する。
		let recovered = false;
		let failure = e;
		// SEO-14: callbackの失敗を、以前のアカウントの認可からの経過として数えない。
		const diagnosticDid = callback ? null : storedDid;
		const hasStoredSession = async () =>
			oauthClient && storedDid ? oauthClient.hasStoredSession(storedDid) : null;
		// 認可コードは使い直せないので、callbackでは時間をおいたやり直しをしない。
		const canRetry = (error: unknown) =>
			callback ? isRetryableRestoreFailure(error) : canRetryRestore(error, hasStoredSession);
		if (oauthClient && storedDid && (await canRetry(e))) {
			const client = oauthClient;
			const did = storedDid;
			const timedOut = e instanceof RestoreTimeoutError;
			// 返らなかった起動時の復元は待ち続け、後から成功したらそれを使う。
			const joined = singleFlightRestore(
				() => client.restore(did, false),
				timedOut ? startup : undefined,
				retryRestoreNow,
			);
			const restoreStale = () => withRestoreTimeout(joined());
			let retried = false;
			try {
				// 返らなかったときは、すぐの補助も同じ復元を待つだけなので、案内を先に出す。
				const first = timedOut ? Promise.reject(e) : restoreStale();
				const restored = await first.catch(async (error: unknown) => {
					if (callback || !(await canRetry(error))) throw error;
					retried = true;
					return waitForStoredSession(restoreStale, error, did, canRetry);
				});
				rememberSession(restored);
				reportOAuthDiagnostic('restore-recovered', {
					error: e,
					did: diagnosticDid,
					storedSession: true,
				});
				recovered = true;
			} catch (error) {
				// セッションが使えないと分かったときは、そのエラーで再ログインを促す。
				// それ以外のすぐの補助の失敗では、元の分類可能なエラーを出す。
				if (retried || hasAuthFailure(error)) failure = error;
			}
		}
		if (!recovered) {
			const lead = callback ? m.oauthCompleteLead() : m.oauthRestoreLead();
			oauthError.set(describeFailure(failure, lead));
			reportOAuthDiagnostic('restore-failed', {
				error: failure,
				did: diagnosticDid,
				storedSession: callback ? null : await hasStoredSession(),
			});
		}
	} finally {
		// AUTH-22。満了は復元の失敗の文言ではなく、満了の案内で伝える。
		if (sessionExpiry.expiredSinceLoad && !get(session)) oauthError.set(null);
		oauthReady.set(true);
	}
}

/** AUTH-02: 保存分が残っている間は oauthReady を立てずに、確認中のままやり直す。 */
async function waitForStoredSession(
	restoreStale: () => Promise<OAuthSession>,
	firstError: unknown,
	did: string,
	canRetry: (error: unknown) => boolean | Promise<boolean>,
): Promise<OAuthSession> {
	let reported = false;
	const wait = (error: unknown) => {
		const waiting = restoreWaitingState(error);
		restoreWaiting.set(waiting);
		// SEO-11: 直らないまま閉じられると終わりの計測が届かないので、入った時点で1回だけ送る。
		if (waiting.kind !== 'unknown' || reported) return;
		reported = true;
		reportOAuthDiagnostic('restore-failed', { error, did, storedSession: true });
	};
	wait(firstError);
	try {
		return await retryRestore(restoreStale, wait, canRetry);
	} finally {
		restoreWaiting.set(null);
	}
}

/** 認可の開始（AUTH-20・AUTH-21）を打ち切るまでの時間。 */
export const AUTH_START_TIMEOUT_MS = 20_000;

/**
 * 認可の開始を打ち切り付きで走らせる。PAR の送信は signal を見ないため、
 * signal を渡すだけでなく待つ側も打ち切る。打ち切った後に PAR が通ると
 * ライブラリがそのまま認可画面へ移ることがあるが、利用者の意図に沿うので止めない。
 */
async function withAuthStartTimeout<T>(start: (signal: AbortSignal) => Promise<T>): Promise<T> {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	// 認可画面へ移ったら打ち切らない。戻る操作で bfcache から復帰したときに、
	// 移動の前に始めた打ち切りで「接続できない」と出さないため。
	const stop = () => clearTimeout(timer);
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			const reason = new DOMException('Authorization start timed out', 'TimeoutError');
			controller.abort(reason);
			reject(reason);
		}, AUTH_START_TIMEOUT_MS);
	});
	globalThis.addEventListener?.('pagehide', stop, { once: true });
	try {
		return await Promise.race([start(controller.signal), timeout]);
	} finally {
		stop();
		globalThis.removeEventListener?.('pagehide', stop);
	}
}

/**
 * 認可画面へ移ったあと、戻る操作でこの画面に戻った。ライブラリは数秒後に
 * `User navigated back` で reject する。利用者の操作なので、ハンドルや接続を疑わせない。
 */
export function isAuthNavigationCancelled(error: unknown): boolean {
	return error instanceof Error && error.message === 'User navigated back';
}

export async function signIn(
	handle: string,
	options: ScopeOptIns & { refreshPermissions?: boolean; privateSpaceMigration?: boolean } = {},
	loginPage?: { ctaPageType?: SignupCtaPageType },
) {
	const analytics =
		loginPage && !options.refreshPermissions
			? signupOAuthOptions('existing_account', loginPage.ctaPageType)
			: {};
	// standard.site は常に要求し、Bluesky クロスポストだけを有効化時に追加する。
	// 先頭 @ や大文字・前後空白を落として handle 解決の失敗を防ぐ。
	const client = getOAuthClient();
	await withAuthStartTimeout(async (signal) => {
		let identifier = handle.startsWith('did:') ? handle : normalizeHandle(handle);
		const accounts = loginPage ? rememberedPrivateSpaceAccounts() : [];
		let privateSpace = options.privateSpace;
		if (accounts.length) {
			const identity = await client.oauthResolver
				.resolveIdentity(identifier, { signal })
				.catch(() => undefined);
			if (identity && accounts.includes(identity.did)) {
				privateSpace = true;
				identifier = identity.did;
			}
		}
		await client.signIn(identifier, {
			scope: buildScope({ ...options, privateSpace }),
			...(options.refreshPermissions ? { prompt: 'consent' as const } : {}),
			...analytics,
			...(options.privateSpaceMigration ? { state: privateSpaceMigrationState(identifier) } : {}),
			signal,
		});
	});
}

function signupOAuthOptions(authPath: SignupAuthPath, ctaPageType?: SignupCtaPageType) {
	if (!get(oauthReady) || get(session)) return {};
	trackSignupEvent('signup_auth_submit', '/login', ctaPageType, authPath);
	return { state: createSignupOAuthState(authPath, ctaPageType) };
}

/**
 * アカウントをまだ持たない利用者向けに、選んだ登録先から OAuth を開始する（AUTH-07）。
 * 登録先でアカウント作成後、そのまま通常の OAuth 認可と Nagi の callback へ進む。
 */
export async function signUp(
	host: SignupHost,
	options: ScopeOptIns = {},
	ctaPageType?: SignupCtaPageType,
) {
	const analytics = signupOAuthOptions('create_account', ctaPageType);
	await withAuthStartTimeout((signal) =>
		getOAuthClient().signIn(signupHostUrl(host), {
			scope: buildScope(options),
			// Nagi の登録先は、create を指定しないとログイン画面を開く。
			...(host === 'nagi' ? { prompt: 'create' as const } : {}),
			...analytics,
			// PDS が対応していれば、現在の Nagi 表示言語を登録画面にも引き継ぐ。
			ui_locales: i18n.locale,
			signal,
		}),
	);
}

export async function signOut(reason: SignOutReason = 'manual') {
	const current = get(session);
	if (!current) return;
	// AppView での Push 解除には有効なセッションが要る。動的 import で循環を避ける。
	try {
		const { unsubscribeAccount } = await import('$lib/notifications/push.svelte');
		await unsubscribeAccount(
			current.did,
			reason === 'data-deletion'
				? 'data_deletion'
				: reason === 'forget'
					? 'account_removed'
					: 'sign_out',
		);
	} catch {
		// AUTH-05
	}
	try {
		if (localStorage.getItem(OAUTH_DID_KEY) === current.did) localStorage.removeItem(OAUTH_DID_KEY);
	} catch {
		// AUTH-02
	}
	// 失効によるセッション削除では一覧に残し、選ばれたときに認可し直す（AUTH-12）。
	registeredAccounts.forget(current.did);
	try {
		await getOAuthClient().signOutSession(current, reason);
	} finally {
		// 終了の計測（SEO-11）が認可からの経過日数を読んだ後に消す（SEO-14）。
		forgetOAuthAuthorization(current.did);
	}
	for (const listener of manualSignOutListeners) listener(current.did);
	if (get(session) === current) session.set(null);
}

const safePath = (path: string) => (path.startsWith('/') && !path.startsWith('//') ? path : '/');

/** 有効化済みの連携を保ったまま、そのアカウントを指定した認可へ進む（戻らない）。 */
async function reauthorizeAccount(did: string, returnTo: string): Promise<void> {
	const { getOptIn } = await import('$lib/optin/scope-optin');
	setOAuthReturnTo(returnTo);
	await signIn(did, getOptIn('crosspost') ? { crosspost: true } : {}, {});
}

/** 起動時の復元の確認が続いている間に、そのアカウントでログインし直す（AUTH-02）。 */
export async function reloginWhileRestoring(next: string): Promise<void> {
	let did: string | null = null;
	try {
		did = localStorage.getItem(OAUTH_DID_KEY);
	} catch {
		// AUTH-02
	}
	if (did) await reauthorizeAccount(did, safePath(next));
	else location.assign('/login');
}

/**
 * 登録済みのアカウントへ切り替える（AUTH-12）。storeは1つのセッションを前提に組まれているので、
 * 差し替えずに画面全体を読み込み直し、起動時の復元と同じ経路を通す。
 * 保存されたセッションが使えなければ、そのアカウントの認可へ進む（戻らない）。
 */
export async function switchAccount(did: string, next = '/'): Promise<void> {
	const target = safePath(next);
	const client = getOAuthClient();
	let restored: OAuthSession;
	try {
		// 成功するとライブラリ側の「最後に使ったアカウント」もこのDIDになる。
		restored = await client.restore(did);
	} catch (error) {
		if (isTransientOAuthFailure(error)) throw error;
		await reauthorizeAccount(did, target);
		return;
	}
	try {
		localStorage.setItem(OAUTH_DID_KEY, restored.did);
	} catch {
		// AUTH-02。ライブラリ側の記録で復元できる。
	}
	// 読み込み直しで進行中の更新を途中で終わらせない（AUTH-27）。
	await waitForRefreshIdle();
	location.assign(target);
}

/** 一覧から外したアカウントの後始末（Push登録の解除・セッションの取り消し）を待つ上限。 */
export const FORGET_ACCOUNT_STEP_TIMEOUT_MS = 10_000;

/**
 * 使用中でないアカウントをこの端末から外す（AUTH-11）。一覧からは先に外し、後始末は失敗や
 * 打ち切りにかかわらず端末の保存分を消して終える。使用中のアカウントはログアウトで外す。
 */
export async function forgetAccount(did: string): Promise<void> {
	if (get(session)?.did === did) return;
	registeredAccounts.forget(did);
	try {
		if (localStorage.getItem(OAUTH_DID_KEY) === did) localStorage.removeItem(OAUTH_DID_KEY);
	} catch {
		// AUTH-02
	}
	try {
		const { forgetPushIntent } = await import('$lib/notifications/push-intent');
		forgetPushIntent(did);
		const { unsubscribeAccount } = await import('$lib/notifications/push.svelte');
		await withStepTimeout(unsubscribeAccount(did, 'account_removed'));
	} catch {
		// NOTIFY-10。解除できなくても端末からは外す。
	}
	try {
		await getOAuthClient().forgetSession(did, FORGET_ACCOUNT_STEP_TIMEOUT_MS);
	} catch {
		// 取り消しの失敗でも、ライブラリか forgetSession が保存分を消している。
	}
	forgetOAuthAuthorization(did);
}

function withStepTimeout(step: Promise<void>): Promise<void> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<void>((resolve) => {
		timer = setTimeout(resolve, FORGET_ACCOUNT_STEP_TIMEOUT_MS);
	});
	return Promise.race([step, timeout]).finally(() => clearTimeout(timer));
}
