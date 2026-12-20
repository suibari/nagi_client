import { onOAuthSessionDeleted, sessionDeletionDiagnostic } from './client';

/**
 * ログインの満了の案内（AUTH-22）。満了したアカウントを端末に持つ。表示にだけ使い、認可の根拠にしない（AUTH-02）。
 */
const EXPIRED_KEY = 'nagi.oauth.expired';

function readExpired(): string | null {
	try {
		const did = (
			JSON.parse(localStorage.getItem(EXPIRED_KEY) ?? 'null') as { did?: unknown } | null
		)?.did;
		return typeof did === 'string' && did.startsWith('did:') ? did : null;
	} catch {
		return null;
	}
}

function writeExpired(did: string | null): void {
	try {
		if (did === null) localStorage.removeItem(EXPIRED_KEY);
		else localStorage.setItem(EXPIRED_KEY, JSON.stringify({ did }));
	} catch {
		// 案内は表示用。保存できなくてもセッションは変わらない。
	}
}

class SessionExpiry {
	/** 満了したアカウントのDID。ログインし直すか、案内を閉じるまで残す。 */
	expired = $state<string | null>(null);
	/** このページの読み込みの後に満了を記録したか。起動時の復元の失敗表示を置き換えるのに使う。 */
	expiredSinceLoad = false;

	constructor() {
		if (typeof window === 'undefined') return;
		this.expired = readExpired();
		// 別タブでのログインし直しや、案内を閉じた操作も反映する。
		window.addEventListener('storage', (event) => {
			if (event.key === EXPIRED_KEY) this.expired = readExpired();
		});
	}

	markExpired(did: string) {
		this.expired = did;
		this.expiredSinceLoad = true;
		writeExpired(did);
	}

	clearExpired() {
		if (this.expired === null) return;
		this.expired = null;
		writeExpired(null);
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
