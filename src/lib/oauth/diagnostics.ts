import { OAUTH_DIAGNOSTIC_PATH, trackUmami } from '$lib/analytics/umami';
import { errorChain } from '$lib/errors/failure-kind';

const LAST_SUCCESS_KEY = 'nagi.oauth.last-success-at';
const AUTHORIZED_AT_KEY = 'nagi.oauth.authorized-at';
const DAY_MS = 86_400_000;
const MAX_DAYS_SINCE_AUTHORIZED = 365;

export type OAuthFailureKind =
	| 'network'
	| 'storage-missing'
	| 'storage-failed'
	| 'refresh-rejected'
	| 'refresh-rejected-after-transient'
	| 'server-unavailable'
	| 'dpop'
	| 'revoked'
	| 'unknown';

function errorText(error: unknown): string {
	if (!(error instanceof Error)) return String(error ?? '');
	const cause = (error as Error & { cause?: unknown }).cause;
	return `${error.name} ${error.message} ${cause instanceof Error ? `${cause.name} ${cause.message}` : ''}`;
}

/** 認可サーバーや識別子の解決先が一時的に応じなかったことを示すHTTPの状態（AUTH-23）。 */
function hasTemporaryServerStatus(error: unknown): boolean {
	let current: unknown = error;
	// cause を循環して持つエラーで止まらないよう、深さを区切る。
	for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth++) {
		const node = current as { status?: unknown; statusCode?: unknown; cause?: unknown };
		for (const value of [node.status, node.statusCode]) {
			if (typeof value === 'number' && (value === 408 || value === 429 || value >= 500))
				return value < 600;
		}
		current = node.cause;
	}
	return false;
}

export function classifyOAuthFailure(error: unknown): OAuthFailureKind {
	const text = errorText(error).toLowerCase();
	if (
		(typeof navigator !== 'undefined' && navigator.onLine === false) ||
		/network|fetch failed|failed to fetch|load failed|timeout|aborterror/.test(text)
	) {
		return 'network';
	}
	if (/invalid_grant|tokenrefresherror|refresh token|session has expired/.test(text)) {
		return 'refresh-rejected';
	}
	if (/tokenrevokederror|revoked/.test(text)) return 'revoked';
	if (hasTemporaryServerStatus(error)) return 'server-unavailable';
	if (/dpop|proof nonce|jwk|cryptokey/.test(text)) return 'dpop';
	if (/not found in session store|no stored session|deleted by another process/.test(text)) {
		return 'storage-missing';
	}
	if (/indexeddb|quota|dataclone|transaction|object store|storage/.test(text)) {
		return 'storage-failed';
	}
	return 'unknown';
}

/** 失敗した段階（SEO-11）。どれとも言えなければ null。 */
export type OAuthFailureStage =
	'identity' | 'metadata' | 'storage' | 'assertion' | 'token' | 'callback';

const markedStages = new WeakMap<object, OAuthFailureStage>();

/** エラーの形からは段階が分からない処理（端末の保存領域・署名の口）で、投げる前に印を付ける。 */
export function markOAuthStage<T>(error: T, stage: OAuthFailureStage): T {
	if (typeof error === 'object' && error !== null && !markedStages.has(error))
		markedStages.set(error, stage);
	return error;
}

const IDENTITY_MESSAGE = /^(Failed to resolve identity: |Issuer mismatch$)/;
const METADATA_MESSAGE =
	/^(Failed to resolve OAuth server metadata |Unable to determine authorization server |No authorization servers found |PDS ".*" not protected by issuer )/;
const STORAGE_MESSAGE =
	/^(Failed to store session |Error while deleting stored value$|The session was deleted by another process$)/;

/**
 * ライブラリのクラス名は本番の圧縮で当てにならず、E2E の差し替えとも食い違うので、
 * 持っている値と文言で見分ける。文言は分類にだけ使い、送らない。
 */
export function oauthFailureStage(error: unknown): OAuthFailureStage | null {
	const chain = errorChain(error);
	for (const node of chain) {
		const marked = markedStages.get(node);
		if (marked) return marked;
	}
	// OAuthCallbackError は原因の文言を写すので、原因があればそちらで判断する。
	const isCallback = (node: object) =>
		(node as { params?: unknown }).params instanceof URLSearchParams;
	const nodes = chain.filter((node) => !isCallback(node));
	const message = (pattern: RegExp) =>
		nodes.some((node) => typeof node.message === 'string' && pattern.test(node.message));
	if (message(IDENTITY_MESSAGE)) return 'identity';
	if (message(METADATA_MESSAGE)) return 'metadata';
	// TokenRefreshError の文言は認可サーバーの説明文のことがあるので、応答を先に見る。
	if (nodes.some(isOAuthResponse)) return 'token';
	if (message(STORAGE_MESSAGE)) return 'storage';
	if (nodes.some((node) => typeof node.sub === 'string' || node.name === 'ZodError'))
		return 'token';
	if (nodes.some((node) => /\/oauth\/token$/.test(requestPath(node)))) return 'token';
	return chain.some(isCallback) ? 'callback' : null;
}

function requestPath(node: Record<string, unknown>): string {
	const { request, response, url } = node as {
		request?: { url?: unknown };
		response?: { url?: unknown };
		url?: unknown;
	};
	for (const value of [request?.url, response?.url, url]) {
		if (typeof value !== 'string' || !value) continue;
		try {
			return new URL(value).pathname;
		} catch {
			// 宛先として使えない値。
		}
	}
	return '';
}

/** OAuthResponseError。error と errorDescription は応答の本文から取り出した値。 */
const isOAuthResponse = (node: Record<string, unknown>): boolean =>
	'errorDescription' in node && typeof node.status === 'number';

const OAUTH_ERRORS = [
	'invalid_grant',
	'invalid_client',
	'invalid_request',
	'invalid_scope',
	'invalid_token',
	'invalid_dpop_proof',
	'use_dpop_nonce',
	'unauthorized_client',
	'unsupported_grant_type',
	'access_denied',
	'server_error',
	'temporarily_unavailable',
] as const;
export type OAuthErrorCode = (typeof OAUTH_ERRORS)[number] | 'other';

/** 認可サーバーが返した error。許可リストに無い値は other にし、そのまま送らない（SEO-11）。 */
export function oauthErrorCode(error: unknown): OAuthErrorCode | null {
	for (const node of errorChain(error)) {
		const code = isOAuthResponse(node)
			? (node.error ?? 'other')
			: node.params instanceof URLSearchParams
				? node.params.get('error')
				: null;
		if (code !== null) return OAUTH_ERRORS.find((known) => known === code) ?? 'other';
	}
	return null;
}

export type OAuthRejectionReason =
	'replayed' | 'auth-mismatch' | 'expired' | 'invalid-token' | 'other';

/**
 * 認可サーバーの error_description を固定の分類に直す（SEO-11）。原文は送らない。
 * 文言は公式の oauth-provider 0.31 と Tranquil のもの。変わったら other になる。
 */
const REJECTION_REASONS: readonly [RegExp, OAuthRejectionReason][] = [
	[/refresh token (replayed|reuse)/i, 'replayed'],
	[
		/client authentication (method mismatch|key)|different key than the client assertion|not issued to this client/i,
		'auth-mismatch',
	],
	[/session expired|refresh token (has )?expired|maximum lifetime/i, 'expired'],
	[/invalid refresh token/i, 'invalid-token'],
];

export function oauthRejectionReason(error: unknown): OAuthRejectionReason | null {
	const response = errorChain(error).find(isOAuthResponse);
	if (!response) return null;
	const description = response.errorDescription;
	if (typeof description !== 'string') return 'other';
	return REJECTION_REASONS.find(([pattern]) => pattern.test(description))?.[1] ?? 'other';
}

export const isTransientOAuthFailure = (error: unknown): boolean => {
	const kind = classifyOAuthFailure(error);
	return kind === 'network' || kind === 'server-unavailable';
};

export function displayMode(): string {
	if (typeof window === 'undefined') return 'unknown';
	if (window.matchMedia?.('(display-mode: standalone)').matches) return 'standalone';
	if ((navigator as Navigator & { standalone?: boolean }).standalone === true) return 'standalone';
	return 'browser';
}

function hoursSinceLastSuccess(): number | null {
	try {
		const value = Number(localStorage.getItem(LAST_SUCCESS_KEY));
		return Number.isFinite(value) && value > 0
			? Math.min(24 * 30, Math.floor((Date.now() - value) / 3_600_000))
			: null;
	} catch {
		return null;
	}
}

export function rememberOAuthSuccess(): void {
	try {
		localStorage.setItem(LAST_SUCCESS_KEY, String(Date.now()));
	} catch {
		// 計測用markerを保存できなくてもsession自体の成否には影響させない。
	}
}

function readAuthorizedAt(): Record<string, number> {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(AUTHORIZED_AT_KEY) ?? '{}');
		return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
	} catch {
		return {};
	}
}

function writeAuthorizedAt(update: (entries: Record<string, number>) => void): void {
	try {
		const entries = readAuthorizedAt();
		update(entries);
		if (Object.keys(entries).length)
			localStorage.setItem(AUTHORIZED_AT_KEY, JSON.stringify(entries));
		else localStorage.removeItem(AUTHORIZED_AT_KEY);
	} catch {
		// 計測用の記録を保存できなくてもsession自体の成否には影響させない。
	}
}

/** SEO-14: callbackでセッションを得たときだけ呼ぶ。 */
export function rememberOAuthAuthorization(did: string, now = Date.now()): void {
	writeAuthorizedAt((entries) => (entries[did] = now));
}

export function forgetOAuthAuthorization(did: string): void {
	writeAuthorizedAt((entries) => delete entries[did]);
}

export function daysSinceAuthorized(
	did: string | null | undefined,
	now = Date.now(),
): number | null {
	if (!did) return null;
	const value = readAuthorizedAt()[did];
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > now)
		return null;
	return Math.min(MAX_DAYS_SINCE_AUTHORIZED, Math.floor(((now - value) / DAY_MS) * 10) / 10);
}

export async function requestPersistentOAuthStorage(): Promise<string> {
	try {
		if (!navigator.storage?.persisted || !navigator.storage.persist) return 'unsupported';
		if (await navigator.storage.persisted()) return 'already-persisted';
		return (await navigator.storage.persist()) ? 'granted' : 'not-granted';
	} catch {
		return 'failed';
	}
}

export type OAuthDiagnosticEvent =
	| 'restore-failed'
	| 'restore-recovered'
	| 'sign-out'
	| 'session-refresh-rejected'
	| 'session-lost-other';

export function reportOAuthDiagnostic(
	event: OAuthDiagnosticEvent,
	options: {
		error?: unknown;
		did?: string | null;
		failure?: OAuthFailureKind;
		/** 端末に保存分が残っているか。確かめられなければ null。 */
		storedSession?: boolean | null;
	} = {},
): void {
	const { error, did, failure, storedSession = null } = options;
	const properties = {
		failure:
			failure ??
			(event === 'session-refresh-rejected'
				? 'refresh-rejected'
				: error
					? classifyOAuthFailure(error)
					: 'none'),
		online: typeof navigator === 'undefined' ? false : navigator.onLine,
		locks: typeof navigator !== 'undefined' && !!navigator.locks,
		display: displayMode(),
		hoursSinceSuccess: hoursSinceLastSuccess(),
		daysSinceAuthorized: daysSinceAuthorized(did),
		stage: oauthFailureStage(error),
		oauthError: oauthErrorCode(error),
		reason: oauthRejectionReason(error),
		storedSession,
	};
	console.warn(`[oauth] ${event}`, properties);
	trackUmami(`oauth_${event.replaceAll('-', '_')}`, OAUTH_DIAGNOSTIC_PATH, properties);
}
