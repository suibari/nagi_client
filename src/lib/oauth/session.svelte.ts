import { writable, get } from 'svelte/store';
import type { SignupAttribution, SignupCtaPageType } from '$lib/analytics/signup-page-type';
import type { BrowserOAuthClient } from '@atproto/oauth-client-browser';
import {
	BLUESKY_ENTRYWAY_URL,
	buildScope,
	getOAuthClient,
	onOAuthSessionDeleted,
	createSignupOAuthState,
	parseSignupOAuthState,
	type ScopeOptIns,
} from './client';
import { normalizeHandle } from '$lib/atproto/handle';
import { i18n } from '$lib/i18n/i18n.svelte';
import {
	isTransientOAuthFailure,
	rememberOAuthSuccess,
	reportOAuthDiagnostic,
	requestPersistentOAuthStorage,
} from './diagnostics';
export type OAuthSession = Awaited<ReturnType<BrowserOAuthClient['restore']>>;
export const session = writable<OAuthSession | null>(null);
export const oauthReady = writable(false);
export const oauthError = writable<string | null>(null);
const OAUTH_RETURN_TO_KEY = 'nagi.oauth.return-to';
const OAUTH_DID_KEY = 'nagi.did';
let explicitSignOut = false;
const sessionReadyListeners = new Set<(value: OAuthSession) => void>();
const signupCallbacks = new WeakMap<OAuthSession, SignupAttribution>();

export function consumeSignupCallback(value: OAuthSession): SignupAttribution | undefined {
	const signup = signupCallbacks.get(value);
	signupCallbacks.delete(value);
	return signup;
}

export function onOAuthSessionReady(listener: (value: OAuthSession) => void): () => void {
	sessionReadyListeners.add(listener);
	return () => sessionReadyListeners.delete(listener);
}

onOAuthSessionDeleted((sub, cause) => {
	if (get(session)?.did === sub) session.set(null);
	try {
		if (localStorage.getItem(OAUTH_DID_KEY) === sub) localStorage.removeItem(OAUTH_DID_KEY);
	} catch {
		// session store側の削除は完了しているのでmarker削除失敗は無視する。
	}
	if (!explicitSignOut) reportOAuthDiagnostic('session-deleted', cause);
});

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

export async function initOAuth() {
	let oauthClient: BrowserOAuthClient | undefined;
	try {
		oauthClient = getOAuthClient();
		const result = await oauthClient.init();
		if (result?.session) {
			const signup = parseSignupOAuthState(result.state);
			if (signup) signupCallbacks.set(result.session, signup);
			rememberSession(result.session);
		} else {
			const did = localStorage.getItem(OAUTH_DID_KEY);
			if (did) rememberSession(await oauthClient.restore(did));
		}
	} catch (e) {
		// public clientのrefresh中に通信だけが落ちた場合、ライブラリ内部の「最後に使ったsub」
		// markerは外れることがある。Nagi側markerから期限切れtokenを許容してsession objectを
		// 復元し、次のAPI呼び出し/online復帰でrefreshを再試行する。
		let recovered = false;
		if (oauthClient && isTransientOAuthFailure(e)) {
			try {
				const did = localStorage.getItem(OAUTH_DID_KEY);
				if (did) {
					rememberSession(await oauthClient.restore(did, false));
					reportOAuthDiagnostic('restore-recovered', e);
					recovered = true;
				}
			} catch {
				// 元の分類可能なエラーを表示・計測する。
			}
		}
		if (!recovered) {
			oauthError.set(e instanceof Error ? e.message : 'OAuth initialization failed');
			reportOAuthDiagnostic('restore-failed', e);
		}
	} finally {
		oauthReady.set(true);
	}
}
export async function signIn(
	handle: string,
	options: ScopeOptIns & { refreshPermissions?: boolean } = {},
) {
	// standard.site は常に要求し、Bluesky クロスポストだけを有効化時に追加する。
	// 先頭 @ や大文字・前後空白を落として handle 解決の失敗を防ぐ。
	await getOAuthClient().signIn(normalizeHandle(handle), {
		scope: buildScope(options),
		...(options.refreshPermissions ? { prompt: 'consent' as const } : {}),
	});
}

/**
 * アカウントをまだ持たない利用者向けに、Bluesky の Entryway から OAuth を開始する。
 * PDS 側でアカウント作成後、そのまま通常の OAuth 認可と Nagi の callback へ進む。
 */
export async function signUp(options: ScopeOptIns = {}, ctaPageType?: SignupCtaPageType) {
	await getOAuthClient().signIn(BLUESKY_ENTRYWAY_URL, {
		scope: buildScope(options),
		...(get(oauthReady) && !get(session) ? { state: createSignupOAuthState(ctaPageType) } : {}),
		// PDS が対応していれば、現在の Nagi 表示言語を登録画面にも引き継ぐ。
		ui_locales: i18n.locale,
	});
}

export async function signOut() {
	const current = get(session);
	if (current) {
		// 認可が切れる前にこのデバイスのプッシュ購読を解除・削除しておく（AppView 呼び出しは
		// 有効なセッションが要るため signOut より先に行う）。循環 import を避け動的読み込み。
		try {
			const { unsubscribeCurrent } = await import('$lib/notifications/push.svelte');
			await unsubscribeCurrent();
		} catch {
			// 購読解除に失敗してもサインアウト自体は続行する。
		}
		localStorage.removeItem(OAUTH_DID_KEY);
		explicitSignOut = true;
		try {
			await current.signOut();
		} finally {
			explicitSignOut = false;
		}
	}
	session.set(null);
}
