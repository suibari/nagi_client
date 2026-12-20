import { onOAuthSessionDeleted, sessionDeletionDiagnostic } from './client';

/**
 * OAuthセッションの満了の案内（AUTH-22・AUTH-23）。満了したアカウントと、満了が近いことの案内を閉じた記録を
 * 端末に持つ。どちらも表示にだけ使い、認可の根拠にしない（AUTH-02）。
 */
const EXPIRED_KEY = 'nagi.oauth.expired';
const REMINDER_DISMISSED_KEY = 'nagi.oauth.expiry-reminder-dismissed';
/** SEO-14が記録する、アカウントごとのフル認可の完了時刻（DID→ミリ秒）。 */
const AUTHORIZED_AT_KEY = 'nagi.oauth.authorized-at';
const DAY_MS = 86_400_000;
/** 認可からこの時間が経ったら、満了が近いことを案内する。 */
export const EXPIRY_REMINDER_AFTER_MS = 12 * DAY_MS;

function readJson(key: string): unknown {
	try {
		return JSON.parse(localStorage.getItem(key) ?? 'null');
	} catch {
		return null;
	}
}

function writeJson(key: string, value: unknown): void {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// 案内は表示用。保存できなくてもセッションは変わらない。
	}
}

function parseExpired(value: unknown): string | null {
	const did = (value as { did?: unknown } | null)?.did;
	return typeof did === 'string' && did.startsWith('did:') ? did : null;
}

function parseTimes(value: unknown): Record<string, number> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
	return Object.fromEntries(
		Object.entries(value).filter(
			(entry): entry is [string, number] =>
				typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0,
		),
	);
}

/** 認可の完了時刻。記録が無い・壊れている・未来なら null（満了が近いことは案内しない）。 */
export function authorizedAt(did: string, now = Date.now()): number | null {
	const value = parseTimes(readJson(AUTHORIZED_AT_KEY))[did];
	return value !== undefined && value <= now ? value : null;
}

class SessionExpiry {
	/** 満了したアカウントのDID。ログインし直すか、案内を閉じるまで残す。 */
	expired = $state<string | null>(null);
	/** 満了が近いことの案内を閉じた認可（DID→その認可の完了時刻）。 */
	dismissedReminders = $state<Record<string, number>>({});
	/** このページの読み込みの後に満了を記録したか。起動時の復元の失敗表示を置き換えるのに使う。 */
	expiredSinceLoad = false;

	constructor() {
		if (typeof window === 'undefined') return;
		this.expired = parseExpired(readJson(EXPIRED_KEY));
		this.dismissedReminders = parseTimes(readJson(REMINDER_DISMISSED_KEY));
		// 別タブでのログインし直しや、案内を閉じた操作も反映する。
		window.addEventListener('storage', (event) => {
			if (event.key === EXPIRED_KEY) this.expired = parseExpired(readJson(EXPIRED_KEY));
			if (event.key === REMINDER_DISMISSED_KEY)
				this.dismissedReminders = parseTimes(readJson(REMINDER_DISMISSED_KEY));
		});
	}

	markExpired(did: string) {
		this.expired = did;
		this.expiredSinceLoad = true;
		writeJson(EXPIRED_KEY, { did });
	}

	clearExpired() {
		if (this.expired === null) return;
		this.expired = null;
		writeJson(EXPIRED_KEY, null);
	}

	/** 満了が近いことを案内するか。閉じた案内は、ログインし直して認可が変わるまで出さない。 */
	remindsBeforeExpiry(did: string, now = Date.now()): boolean {
		const at = authorizedAt(did, now);
		return (
			at !== null && now - at >= EXPIRY_REMINDER_AFTER_MS && this.dismissedReminders[did] !== at
		);
	}

	dismissReminder(did: string, now = Date.now()) {
		const at = authorizedAt(did, now);
		if (at === null) return;
		this.dismissedReminders = { ...parseTimes(readJson(REMINDER_DISMISSED_KEY)), [did]: at };
		writeJson(REMINDER_DISMISSED_KEY, this.dismissedReminders);
	}
}

export const sessionExpiry = new SessionExpiry();

/** 更新トークンが拒否されて保存したセッションが消えたことを、満了として記録する。 */
export function handleSessionDeleted(sub: string, cause: unknown): void {
	if (sessionDeletionDiagnostic(cause, undefined) === 'session-refresh-rejected') {
		sessionExpiry.markExpired(sub);
	}
}

onOAuthSessionDeleted(handleSessionDeleted);
