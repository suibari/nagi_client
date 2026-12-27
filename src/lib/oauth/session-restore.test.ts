import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AUTH-02: 起動時の復元が一時的な失敗で終わらないとき、未ログインと確定せずにやり直す。
const oauth = vi.hoisted(() => ({ init: vi.fn(), restore: vi.fn(), hasStoredSession: vi.fn() }));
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

import { FetchRequestError, FetchResponseError, OAuthResponseError } from '@atproto/oauth-client';
import { errorTextMessage } from '$lib/errors/failure-message';
import { failedRequestHost } from '$lib/errors/failure-server';
import {
	isRetryableRestoreFailure,
	RESTORE_RETRY_DELAYS_MS,
	STARTUP_RESTORE_TIMEOUT_MS,
	describeRestoreWaiting,
	retryRestoreNow,
} from './restore-retry';
import {
	initOAuth,
	oauthError,
	oauthReady,
	restoreWaiting,
	session,
	userPdsServer,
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
const UNAVAILABLE = { kind: 'unavailable', host: null };
// ライブラリが認可サーバーの情報を取りに行って失敗したときの形。
const metadataUrl = (host: string) => `https://${host}/.well-known/oauth-authorization-server`;
const unreachable = (host: string) =>
	new FetchRequestError(new Request(metadataUrl(host)), undefined, undefined, {
		cause: new TypeError('Failed to fetch'),
	});
const metadataUnavailable = (host: string) =>
	new FetchResponseError(new Response('', { status: 503 }), 503, 'Unexpected status code 503', {
		cause: new Request(metadataUrl(host)),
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
	restoreWaiting.set(null);
	oauth.hasStoredSession.mockResolvedValue(false);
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
		expect(get(restoreWaiting)).toEqual(UNAVAILABLE);

		await advance(5_000);
		expect(oauth.restore).toHaveBeenCalledTimes(2);
		expect(get(oauthReady)).toBe(false);

		await advance(15_000);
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

	it('waits 5s, 15s, 30s, 60s and then every 5 minutes between retries', async () => {
		expect(RESTORE_RETRY_DELAYS_MS).toEqual([5_000, 15_000, 30_000, 60_000, 300_000]);
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValue(unavailable());
		void initOAuth();
		await advance(0);
		expect(oauth.restore).toHaveBeenCalledTimes(1);
		let calls = 1;
		for (const delay of [5_000, 15_000, 30_000, 60_000, 300_000, 300_000, 300_000]) {
			await advance(delay - 1);
			expect(oauth.restore).toHaveBeenCalledTimes(calls);
			await advance(1);
			expect(oauth.restore).toHaveBeenCalledTimes(++calls);
		}
		expect(get(oauthReady)).toBe(false);
	});

	it('names the server that could not be reached while waiting', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore
			.mockRejectedValueOnce(unreachable('pds.nagi.nexus'))
			.mockRejectedValueOnce(metadataUnavailable('bsky.social'))
			.mockResolvedValueOnce(account);
		const done = initOAuth();
		await advance(0);
		expect(get(restoreWaiting)).toEqual({ kind: 'unavailable', host: 'pds.nagi.nexus' });
		await advance(5_000);
		expect(get(restoreWaiting)).toEqual({ kind: 'unavailable', host: 'bsky.social' });
		await advance(15_000);
		await done;
		expect(get(restoreWaiting)).toBeNull();
	});

	it('retries immediately when asked, without waiting for the timer', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(account);
		const done = initOAuth();
		await advance(0);
		expect(get(restoreWaiting)).toEqual(UNAVAILABLE);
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
		expect(get(restoreWaiting)).toEqual({ kind: 'offline', host: null });
		await advance(60_000);
		expect(get(oauthReady)).toBe(false);
	});

	it('stops and asks to log in again only when the stored session turns out to be gone', async () => {
		oauth.init.mockRejectedValue(networkError());
		oauth.restore.mockRejectedValueOnce(networkError()).mockRejectedValueOnce(deletedSession());
		const done = initOAuth();
		await advance(5_000);
		await done;
		expect(get(session)).toBeNull();
		expect(get(oauthReady)).toBe(true);
		expect(get(restoreWaiting)).toBeNull();
		expect(errorTextMessage(get(oauthError))).toBe(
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
		expect(errorTextMessage(get(oauthError))).toBe(
			'ログイン状態を確認できませんでした。もう一度ログインしてから、お試しください。',
		);
	});

	it('does not retry when the refresh was rejected', async () => {
		oauth.init.mockRejectedValue(refreshRejected());
		await initOAuth();
		expect(oauth.restore).not.toHaveBeenCalled();
		expect(get(oauthReady)).toBe(true);
		expect(errorTextMessage(get(oauthError))).toBe(
			'ログイン状態を確認できませんでした。もう一度ログインしてから、お試しください。',
		);
	});

	it('does not retry without a remembered account', async () => {
		localStorage.removeItem('nagi.did');
		oauth.init.mockRejectedValue(networkError());
		await initOAuth();
		expect(oauth.restore).not.toHaveBeenCalled();
		expect(get(oauthReady)).toBe(true);
		expect(errorTextMessage(get(oauthError))).toBe(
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
		expect(errorTextMessage(get(oauthError))).toBe(
			'ログインを完了できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
	});
});

describe('initOAuth on an unknown failure while the stored session remains (AUTH-02)', () => {
	const UNKNOWN = { kind: 'unknown', host: null } as const;
	const unknown = () => new Error('Unexpected identity response');
	const events = () => diagnostics.reportOAuthDiagnostic.mock.calls;

	beforeEach(() => oauth.hasStoredSession.mockResolvedValue(true));

	it('restores the stored session at once without logging out', async () => {
		const error = unknown();
		oauth.init.mockRejectedValue(error);
		oauth.restore.mockResolvedValueOnce(account);
		await initOAuth();
		expect(oauth.restore.mock.calls).toEqual([[DID, false]]);
		expect(get(session)).toBe(account);
		expect(get(oauthError)).toBeNull();
		expect(events()).toEqual([['restore-recovered', { error, did: DID, storedSession: true }]]);
	});

	it('keeps checking, reports the failure once, and recovers later', async () => {
		const error = unknown();
		oauth.init.mockRejectedValue(unknown());
		oauth.restore
			.mockRejectedValueOnce(error)
			.mockRejectedValueOnce(unknown())
			.mockResolvedValueOnce(account);
		const done = initOAuth();
		await advance(0);
		expect(get(restoreWaiting)).toEqual(UNKNOWN);
		expect(get(oauthReady)).toBe(false);
		expect(get(oauthError)).toBeNull();
		await advance(5_000);
		expect(get(restoreWaiting)).toEqual(UNKNOWN);
		expect(events()).toEqual([['restore-failed', { error, did: DID, storedSession: true }]]);
		await advance(15_000);
		await done;
		expect(get(session)).toBe(account);
		expect(get(restoreWaiting)).toBeNull();
		expect(events().map(([event]) => event)).toEqual(['restore-failed', 'restore-recovered']);
	});

	it('ends the check once the stored session turns out to be rejected', async () => {
		oauth.init.mockRejectedValue(unknown());
		oauth.restore.mockRejectedValueOnce(unknown()).mockRejectedValueOnce(refreshRejected());
		const done = initOAuth();
		await advance(0);
		oauth.hasStoredSession.mockResolvedValue(false);
		await advance(5_000);
		await done;
		expect(get(oauthReady)).toBe(true);
		expect(get(session)).toBeNull();
		expect(events().map(([event, options]) => [event, options.storedSession])).toEqual([
			['restore-failed', true],
			['restore-failed', false],
		]);
	});

	it.each([false, null])(
		'ends as logged out when nothing is known to remain (%s)',
		async (left) => {
			oauth.hasStoredSession.mockResolvedValue(left);
			oauth.init.mockRejectedValue(unknown());
			await initOAuth();
			expect(oauth.restore).not.toHaveBeenCalled();
			expect(get(oauthReady)).toBe(true);
			expect(errorTextMessage(get(oauthError))).toBe(
				'ログイン状態を確認できませんでした。もう一度お試しください。',
			);
			expect(events()[0][1]).toMatchObject({ storedSession: left });
		},
	);

	it('does not keep a rejected session, even if its deletion failed', async () => {
		oauth.init.mockRejectedValue(refreshRejected());
		await initOAuth();
		expect(oauth.restore).not.toHaveBeenCalled();
		expect(get(oauthReady)).toBe(true);
	});

	it('does not fall back to the old session when returning from authorization', async () => {
		vi.stubGlobal('location', { pathname: '/oauth/callback' });
		oauth.init.mockRejectedValue(unknown());
		await initOAuth();
		expect(oauth.restore).not.toHaveBeenCalled();
		expect(get(oauthReady)).toBe(true);
		expect(events()[0][1]).toMatchObject({ did: null, storedSession: null });
	});

	it('tells what is happening politely and offers a way out', () => {
		expect(describeRestoreWaiting(UNKNOWN)).toEqual({
			message:
				'ログイン状態をまだ確認できていません。自動で確認を続けます。しばらくたっても変わらないときは、ログインし直してください。',
			statusLink: false,
		});
	});
});

describe('initOAuth when the restore never returns', () => {
	const SLOW = { kind: 'slow', host: null } as const;
	const never = () => new Promise<never>(() => {});
	/** 外から解決できる復元。 */
	function deferred<T>() {
		let resolve!: (value: T) => void;
		let reject!: (error: unknown) => void;
		const promise = new Promise<T>((ok, ng) => {
			resolve = ok;
			reject = ng;
		});
		return { promise, resolve, reject };
	}

	it('waits 10 seconds, then shows the notice with the retry button instead of logging out', async () => {
		expect(STARTUP_RESTORE_TIMEOUT_MS).toBe(10_000);
		oauth.init.mockReturnValue(never());
		oauth.restore.mockReturnValue(never());
		void initOAuth();
		await advance(STARTUP_RESTORE_TIMEOUT_MS - 1);
		expect(get(restoreWaiting)).toBeNull();
		await advance(1);
		expect(get(restoreWaiting)).toEqual(SLOW);
		expect(get(oauthReady)).toBe(false);
		expect(get(session)).toBeNull();
		expect(get(oauthError)).toBeNull();
		expect(errorTextMessage(describeRestoreWaiting(SLOW))).toBe(
			'ログイン状態の確認に時間がかかっているため、まだ確認できていません。自動で確認を続けます。しばらくたっても変わらないときは、タブを閉じて開き直してください。',
		);
		await advance(10 * 60_000);
		expect(get(oauthReady)).toBe(false);
		expect(get(restoreWaiting)).toEqual(SLOW);
	});

	it('uses the late result of the first restore and clears the notice', async () => {
		const first = deferred<{ session: OAuthSession }>();
		oauth.init.mockReturnValue(first.promise);
		const done = initOAuth();
		await advance(STARTUP_RESTORE_TIMEOUT_MS);
		expect(get(restoreWaiting)).toEqual(SLOW);
		first.resolve({ session: account });
		await done;
		expect(get(session)).toBe(account);
		expect(get(oauthReady)).toBe(true);
		expect(get(restoreWaiting)).toBeNull();
		expect(get(oauthError)).toBeNull();
		// 起動時の復元を待っている間は、別の復元を重ねない。
		expect(oauth.restore).not.toHaveBeenCalled();
	});

	it('uses the late result even when it arrives during a later wait', async () => {
		const first = deferred<{ session: OAuthSession }>();
		oauth.init.mockReturnValue(first.promise);
		const done = initOAuth();
		// 起動時の上限 + やり直しの待ち + やり直しの上限を過ぎても、まだ返らない。
		await advance(STARTUP_RESTORE_TIMEOUT_MS + 5_000 + STARTUP_RESTORE_TIMEOUT_MS + 1_000);
		expect(get(restoreWaiting)).toEqual(SLOW);
		first.resolve({ session: account });
		await done;
		expect(get(session)).toBe(account);
		expect(get(restoreWaiting)).toBeNull();
		expect(oauth.restore).not.toHaveBeenCalled();
	});

	it('restores on retry once the first restore has failed after the timeout', async () => {
		const first = deferred<{ session: OAuthSession }>();
		oauth.init.mockReturnValue(first.promise);
		oauth.restore.mockResolvedValueOnce(account);
		const done = initOAuth();
		await advance(STARTUP_RESTORE_TIMEOUT_MS);
		first.reject(networkError());
		await advance(0);
		expect(get(oauthReady)).toBe(false);
		retryRestoreNow();
		await done;
		expect(oauth.restore).toHaveBeenCalledTimes(1);
		expect(oauth.restore).toHaveBeenCalledWith(DID, false);
		expect(get(session)).toBe(account);
		expect(get(restoreWaiting)).toBeNull();
	});

	it('does not stack restores on repeated retries while one is still pending', async () => {
		oauth.init.mockRejectedValue(networkError());
		const second = deferred<OAuthSession>();
		oauth.restore.mockRejectedValueOnce(networkError()).mockReturnValueOnce(second.promise);
		const done = initOAuth();
		await advance(0);
		expect(get(restoreWaiting)).toEqual(UNAVAILABLE);
		retryRestoreNow();
		await advance(STARTUP_RESTORE_TIMEOUT_MS);
		expect(get(restoreWaiting)).toEqual(SLOW);
		for (let i = 0; i < 3; i++) {
			retryRestoreNow();
			await advance(1_000);
		}
		await advance(10 * 60_000);
		// 2回目の復元が返るまで、3回目を呼ばない（Web Lock の待ちを積まない）。
		expect(oauth.restore).toHaveBeenCalledTimes(2);
		// 待ちの途中で返っても、その結果を使い、新しく呼び直さない。
		second.resolve(account);
		await done;
		expect(oauth.restore).toHaveBeenCalledTimes(2);
		expect(get(session)).toBe(account);
		expect(get(restoreWaiting)).toBeNull();
	});

	it('names the server when a retry fails with a known destination', async () => {
		const first = deferred<{ session: OAuthSession }>();
		oauth.init.mockReturnValue(first.promise);
		oauth.restore.mockRejectedValueOnce(metadataUnavailable('bsky.social'));
		void initOAuth();
		await advance(STARTUP_RESTORE_TIMEOUT_MS);
		first.reject(networkError());
		await advance(0);
		retryRestoreNow();
		await advance(0);
		expect(get(restoreWaiting)).toEqual({ kind: 'unavailable', host: 'bsky.social' });
	});

	it('does not show any notice when the restore returns quickly', async () => {
		oauth.init.mockResolvedValue({ session: account });
		await initOAuth();
		await advance(STARTUP_RESTORE_TIMEOUT_MS * 2);
		expect(get(session)).toBe(account);
		expect(get(restoreWaiting)).toBeNull();
		expect(oauth.restore).not.toHaveBeenCalled();
	});

	it('does not time out on the OAuth callback or without a remembered account', async () => {
		const first = deferred<{ session: OAuthSession }>();
		vi.stubGlobal('location', { pathname: '/oauth/callback' });
		oauth.init.mockReturnValue(first.promise);
		const done = initOAuth();
		await advance(STARTUP_RESTORE_TIMEOUT_MS * 2);
		expect(get(restoreWaiting)).toBeNull();
		expect(get(oauthReady)).toBe(false);
		first.resolve({ session: account });
		await done;
		expect(get(session)).toBe(account);
	});
});

describe('restore waiting notice', () => {
	it('takes the host from the failed request of the library errors', () => {
		expect(failedRequestHost(unreachable('pds.nagi.nexus'))).toBe('pds.nagi.nexus');
		expect(failedRequestHost(metadataUnavailable('pds.example.com:8443'))).toBe(
			'pds.example.com:8443',
		);
		const tokenResponse = new Response('{}', { status: 503 });
		Object.defineProperty(tokenResponse, 'url', { value: 'https://bsky.social/oauth/token' });
		expect(
			failedRequestHost(
				new Error('refresh failed', {
					cause: new OAuthResponseError(tokenResponse, { error: 'server_error' }),
				}),
			),
		).toBe('bsky.social');
		expect(failedRequestHost(networkError())).toBeNull();
		expect(failedRequestHost(unavailable())).toBeNull();
	});

	it('names the Nagi server, a Bluesky server or the user server by host, or falls back to the generic text', () => {
		expect(describeRestoreWaiting({ kind: 'unavailable', host: 'pds.nagi.nexus' })).toEqual({
			message:
				'Nagiのサーバーに接続できないため、ログイン状態を確認できていません。復旧までしばらくお待ちください。自動で確認を続けます。',
			statusLink: true,
		});
		expect(describeRestoreWaiting({ kind: 'unavailable', host: 'bsky.social' })).toEqual({
			message:
				'Blueskyのサーバー（bsky.social）に接続できないため、ログイン状態を確認できていません。復旧までしばらくお待ちください。自動で確認を続けます。',
			statusLink: false,
		});
		expect(describeRestoreWaiting({ kind: 'unavailable', host: 'pds.example.com' })).toEqual({
			message:
				'ご利用のサーバー（pds.example.com）に接続できないため、ログイン状態を確認できていません。復旧までしばらくお待ちください。自動で確認を続けます。',
			statusLink: false,
		});
		expect(describeRestoreWaiting({ kind: 'unavailable', host: null })).toEqual({
			message:
				'サーバーに接続できないため、ログイン状態を確認できていません。自動で確認を続けます。',
			statusLink: false,
		});
		expect(describeRestoreWaiting({ kind: 'offline', host: null })).toEqual({
			message:
				'インターネットに接続されていないため、ログイン状態を確認できていません。接続が戻ると、自動で確認を続けます。',
			statusLink: false,
		});
	});
});

describe('userPdsServer (UI-24)', () => {
	it('ログインしたアカウントの PDS を、失敗の文言の接続先として覚える', async () => {
		const withPds = (aud: string) =>
			({ did: DID, getTokenInfo: vi.fn(async () => ({ aud })) }) as unknown as OAuthSession;
		oauth.init.mockResolvedValue({ session: withPds('https://pds.example.com') });
		await initOAuth();
		await vi.waitFor(() =>
			expect(userPdsServer()).toEqual({ kind: 'user', host: 'pds.example.com' }),
		);
		session.set(null);
		expect(userPdsServer()).toBeNull();
	});
});
