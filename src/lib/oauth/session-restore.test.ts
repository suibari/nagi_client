import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AUTH-02: 起動時の復元が一時的な失敗で終わらないとき、未ログインと確定せずにやり直す。
const oauth = vi.hoisted(() => ({ init: vi.fn(), restore: vi.fn() }));
const diagnostics = vi.hoisted(() => ({ reportOAuthDiagnostic: vi.fn() }));
vi.mock('./client', async (importOriginal) => ({
	...(await importOriginal<typeof import('./client')>()),
	getOAuthClient: () => oauth,
}));
vi.mock('./diagnostics', async (importOriginal) => ({
	...(await importOriginal<typeof import('./diagnostics')>()),
	rememberOAuthSuccess: vi.fn(),
	reportOAuthDiagnostic: diagnostics.reportOAuthDiagnostic,
	requestPersistentOAuthStorage: vi.fn(),
}));

import { isRetryableRestoreFailure, retryRestoreNow } from './restore-retry';
import {
	initOAuth,
	oauthError,
	oauthReady,
	restoreWaiting,
	session,
	type OAuthSession,
} from './session.svelte';

const DID = 'did:plc:restore';
const account = { did: DID } as unknown as OAuthSession;
const networkError = () => new TypeError('Failed to fetch');
const unavailable = () =>
	Object.assign(new Error('Service Unavailable'), { status: 503, error: 'server_error' });
// ライブラリの TokenRefreshError の形（sub を持ち、HTTP のステータスを持たない）。
const refreshRejected = () =>
	Object.assign(new Error('The session was revoked'), {
		sub: DID,
		cause: Object.assign(new Error('invalid_grant'), { status: 400, error: 'invalid_grant' }),
	});
const deletedSession = () =>
	Object.assign(new Error('The session was deleted by another process'), { sub: DID });

/** やり直しの待ちを1回ぶん進める。 */
async function advance(ms: number) {
	await vi.advanceTimersByTimeAsync(ms);
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetAllMocks();
	session.set(null);
	oauthReady.set(false);
	oauthError.set(null);
	const storage = new Map<string, string>([['nagi.did', DID]]);
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	vi.stubGlobal('navigator', { onLine: true });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('isRetryableRestoreFailure', () => {
	it('treats network failures and temporary server failures as retryable', () => {
		expect(isRetryableRestoreFailure(networkError())).toBe(true);
		expect(isRetryableRestoreFailure(unavailable())).toBe(true);
		expect(
			isRetryableRestoreFailure(Object.assign(new Error('Too Many Requests'), { status: 429 })),
		).toBe(true);
	});

	it('does not retry when the stored session is gone, even while offline', () => {
		vi.stubGlobal('navigator', { onLine: false });
		expect(isRetryableRestoreFailure(refreshRejected())).toBe(false);
		expect(isRetryableRestoreFailure(deletedSession())).toBe(false);
		expect(isRetryableRestoreFailure(networkError())).toBe(true);
	});

	it('does not retry rejected requests or unknown failures', () => {
		expect(
			isRetryableRestoreFailure(Object.assign(new Error('Bad Request'), { status: 400 })),
		).toBe(false);
		expect(isRetryableRestoreFailure(new Error('IndexedDB transaction failed'))).toBe(false);
	});
});

describe('initOAuth on a temporary failure', () => {
	it('keeps checking instead of logging out, and restores once the server is back', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore
			.mockRejectedValueOnce(networkError())
			.mockRejectedValueOnce(unavailable())
			.mockResolvedValueOnce(account);
		const done = initOAuth();
		await advance(0);
		expect(get(oauthReady)).toBe(false);
		expect(get(session)).toBeNull();
		expect(get(restoreWaiting)).toBe('unavailable');

		await advance(2_000);
		expect(oauth.restore).toHaveBeenCalledTimes(2);
		expect(get(oauthReady)).toBe(false);

		await advance(5_000);
		await done;
		expect(oauth.restore).toHaveBeenCalledTimes(3);
		// 更新のトークンを使わずに復元する（更新は最初のAPI呼び出しに任せる）。
		for (const call of oauth.restore.mock.calls) expect(call).toEqual([DID, false]);
		expect(get(session)).toBe(account);
		expect(get(oauthReady)).toBe(true);
		expect(get(oauthError)).toBeNull();
		expect(get(restoreWaiting)).toBeNull();
		expect(diagnostics.reportOAuthDiagnostic.mock.calls.map(([event]) => event)).toEqual([
			'restore-recovered',
		]);
	});

	it('retries the refresh failure of a 503 response, not only network errors', async () => {
		oauth.init.mockRejectedValue(unavailable());
		oauth.restore.mockResolvedValueOnce(account);
		await initOAuth();
		expect(oauth.restore).toHaveBeenCalledWith(DID, false);
		expect(get(session)).toBe(account);
	});

	it('retries immediately when asked, without waiting for the timer', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(account);
		const done = initOAuth();
		await advance(0);
		expect(get(restoreWaiting)).toBe('unavailable');
		retryRestoreNow();
		await done;
		expect(get(session)).toBe(account);
	});

	it('shows offline while the device is offline', async () => {
		vi.stubGlobal('navigator', { onLine: false });
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValue(networkError());
		void initOAuth();
		await advance(0);
		expect(get(restoreWaiting)).toBe('offline');
		await advance(60_000);
		expect(get(oauthReady)).toBe(false);
	});

	it('stops and asks to log in again only when the stored session turns out to be gone', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValueOnce(networkError()).mockRejectedValueOnce(deletedSession());
		const done = initOAuth();
		await advance(2_000);
		await done;
		expect(get(session)).toBeNull();
		expect(get(oauthReady)).toBe(true);
		expect(get(restoreWaiting)).toBeNull();
		expect(get(oauthError)).toBe(
			'ログイン状態を確認できませんでした。もう一度ログインしてから、お試しください。',
		);
		expect(diagnostics.reportOAuthDiagnostic.mock.calls.map(([event]) => event)).toEqual([
			'restore-failed',
		]);
	});

	it('asks to log in again when the immediate fallback finds the session gone', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValueOnce(deletedSession());
		await initOAuth();
		expect(oauth.restore).toHaveBeenCalledTimes(1);
		expect(get(oauthReady)).toBe(true);
		expect(get(oauthError)).toBe(
			'ログイン状態を確認できませんでした。もう一度ログインしてから、お試しください。',
		);
	});

	it('does not retry when the refresh was rejected', async () => {
		oauth.init.mockRejectedValue(refreshRejected());
		await initOAuth();
		expect(oauth.restore).not.toHaveBeenCalled();
		expect(get(oauthReady)).toBe(true);
		expect(get(oauthError)).toBe(
			'ログイン状態を確認できませんでした。もう一度ログインしてから、お試しください。',
		);
	});

	it('does not retry without a remembered account', async () => {
		localStorage.removeItem('nagi.did');
		oauth.init.mockRejectedValue(networkError());
		await initOAuth();
		expect(oauth.restore).not.toHaveBeenCalled();
		expect(get(oauthReady)).toBe(true);
		expect(get(oauthError)).toBe(
			'ログイン状態を確認できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
	});

	it('does not wait on the OAuth callback, because the code cannot be reused', async () => {
		vi.stubGlobal('location', { pathname: '/oauth/callback' });
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValue(networkError());
		await initOAuth();
		expect(oauth.restore).toHaveBeenCalledTimes(1);
		expect(get(oauthReady)).toBe(true);
		expect(get(oauthError)).toBe(
			'ログインを完了できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
	});
});
