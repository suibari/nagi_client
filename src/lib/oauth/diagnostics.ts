import { track, type BeforeSendEvent } from '@vercel/analytics';
import { OAUTH_DIAGNOSTIC_PATH, trackUmami, type DiagnosticPath } from '$lib/analytics/umami';

const LAST_SUCCESS_KEY = 'nagi.oauth.last-success-at';
const AUTHORIZED_AT_KEY = 'nagi.oauth.authorized-at';
const DAY_MS = 86_400_000;
const MAX_DAYS_SINCE_AUTHORIZED = 365;

export function redactOAuthAnalyticsUrl(event: BeforeSendEvent): BeforeSendEvent {
	return event.type === 'event'
		? { ...event, url: new URL(OAUTH_DIAGNOSTIC_PATH, location.origin).href }
		: event;
}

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
	options: { error?: unknown; did?: string | null; failure?: OAuthFailureKind } = {},
): void {
	const { error, did, failure } = options;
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
	};
	console.warn(`[oauth] ${event}`, properties);
	sendDiagnosticEvent(`oauth_${event.replaceAll('-', '_')}`, OAUTH_DIAGNOSTIC_PATH, properties);
}

/** SEO-08の診断と同じ条件で、VercelとUmamiへ同じ項目を送る。 */
export function sendDiagnosticEvent(
	name: string,
	path: DiagnosticPath,
	properties: Record<string, string | number | boolean | null>,
): void {
	try {
		track(name, properties);
	} catch {
		// Vercelの送信に失敗してもUmamiへは送る。
	}
	trackUmami(name, path, properties);
}
