/**
 * AUTH-23: トークンの更新の一時的な失敗ではセッションを残して試し直し、
 * 明確な拒否では試し直さずにセッションを終える（再ログインの案内は AUTH-22・#466）。ライブラリの SessionGetter を実物で使い、
 * 更新を担う認可サーバーだけを差し替える。
 */
import {
	OAuthResponseError,
	SessionGetter,
	type OAuthServerFactory,
	type Session,
	type SessionStore,
} from '@atproto/oauth-client-browser';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const diagnostics = vi.hoisted(() => {
	// 通信の復帰を受け取れるよう、モジュールの読み込み前に window を置く。
	(globalThis as { window?: unknown }).window ??= new EventTarget();
	return { reportOAuthDiagnostic: vi.fn() };
});

vi.mock('./diagnostics', async (importOriginal) => ({
	...(await importOriginal<typeof import('./diagnostics')>()),
	reportOAuthDiagnostic: diagnostics.reportOAuthDiagnostic,
	rememberOAuthSuccess: vi.fn(),
	requestPersistentOAuthStorage: vi.fn(),
}));

import { observeRefreshOutcome, reportSessionDeletion } from './client';
import { clearRefreshDeferred, REFRESH_RETRY_DELAYS_MS } from './refresh-retry';
import { session, type OAuthSession } from './session.svelte';
import { handleSessionDeleted, sessionExpiry } from './session-expiry.svelte';

const ALICE = 'did:plc:alice' as const;
let storage: Map<string, string>;
let stored: Map<string, Session>;
let refresh: ReturnType<typeof vi.fn>;
let getter: SessionGetter;

function expiredSession(refreshToken = 'refresh-1'): Session {
	return {
		dpopKey: {} as Session['dpopKey'],
		authMethod: { method: 'none' },
		tokenSet: {
			iss: 'https://auth.example',
			sub: ALICE,
			aud: 'https://pds.example',
			scope: 'atproto',
			access_token: 'access-1',
			refresh_token: refreshToken,
			token_type: 'DPoP',
			expires_at: new Date(Date.now() - 60_000).toISOString(),
		},
	};
}

function freshTokenSet() {
	return {
		...expiredSession().tokenSet,
		access_token: 'access-2',
		refresh_token: 'refresh-2',
		expires_at: new Date(Date.now() + 3_600_000).toISOString(),
	};
}

const networkFailure = () =>
	Object.assign(new Error('Failed to fetch', { cause: new TypeError('Failed to fetch') }), {
		statusCode: 500,
	});
const invalidGrant = () =>
	new OAuthResponseError(new Response(null, { status: 400 }), { error: 'invalid_grant' });

beforeEach(() => {
	vi.useFakeTimers();
	diagnostics.reportOAuthDiagnostic.mockReset();
	clearRefreshDeferred(ALICE);
	storage = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	stored = new Map([[ALICE, expiredSession()]]);
	const store: SessionStore = {
		get: async (sub) => stored.get(sub),
		set: async (sub, value) => void stored.set(sub, value),
		del: async (sub) => void stored.delete(sub),
	};
	refresh = vi.fn();
	const serverFactory = {
		fromIssuer: async () => ({ refresh, authMethod: { method: 'none' } }),
	} as unknown as OAuthServerFactory;
	// SessionGetter が使うのはロックだけ。
	const runtime = {
		hasImplementationLock: true,
		usingLock: <T>(_name: string, fn: () => T) => fn(),
	} as unknown as ConstructorParameters<typeof SessionGetter>[2];
	getter = new SessionGetter(store, serverFactory, runtime, {
		onSessionDeleted: (sub, cause) => {
			reportSessionDeletion(sub, cause, undefined);
			handleSessionDeleted(sub, cause);
			// ライブラリの削除の通知を受けたときの session.svelte.ts と同じく、使っていたセッションを外す。
			if (get(session)?.did === sub) session.set(null);
		},
	});
	observeRefreshOutcome(getter);
	storage.set('nagi.did', ALICE);
	session.set({
		did: ALICE,
		getTokenInfo: (refreshMode: boolean | 'auto' = 'auto') => getter.getSession(ALICE, refreshMode),
	} as unknown as OAuthSession);
});

afterEach(() => {
	session.set(null);
	sessionExpiry.clearExpired();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const currentSession = () => get(session)!;

describe('transient refresh failures', () => {
	it('keeps the session, retries with backoff, and recovers without logging out', async () => {
		refresh
			.mockRejectedValueOnce(networkFailure())
			.mockRejectedValueOnce(
				new OAuthResponseError(new Response(null, { status: 503 }), { error: 'server_error' }),
			)
			.mockResolvedValueOnce(freshTokenSet());

		await expect(currentSession().getTokenInfo('auto')).rejects.toThrow();
		expect(stored.get(ALICE)?.tokenSet.refresh_token).toBe('refresh-1');
		expect(get(session)?.did).toBe(ALICE);

		await vi.advanceTimersByTimeAsync(REFRESH_RETRY_DELAYS_MS[0]);
		expect(refresh).toHaveBeenCalledTimes(2);
		expect(get(session)?.did).toBe(ALICE);

		await vi.advanceTimersByTimeAsync(REFRESH_RETRY_DELAYS_MS[1]);
		expect(refresh).toHaveBeenCalledTimes(3);
		expect(stored.get(ALICE)?.tokenSet.refresh_token).toBe('refresh-2');
		expect(get(session)?.did).toBe(ALICE);
		expect(diagnostics.reportOAuthDiagnostic).not.toHaveBeenCalled();
		expect(sessionExpiry.expired).toBeNull();

		// 回復した後は試し直さない。
		await vi.advanceTimersByTimeAsync(REFRESH_RETRY_DELAYS_MS.at(-1)! * 2);
		expect(refresh).toHaveBeenCalledTimes(3);
	});

	it('retries at once when the browser comes back online', async () => {
		refresh.mockRejectedValueOnce(networkFailure()).mockResolvedValueOnce(freshTokenSet());
		await expect(currentSession().getTokenInfo('auto')).rejects.toThrow();
		window.dispatchEvent(new Event('online'));
		await vi.advanceTimersByTimeAsync(0);
		expect(refresh).toHaveBeenCalledTimes(2);
		expect(stored.get(ALICE)?.tokenSet.refresh_token).toBe('refresh-2');
	});
});

describe('explicit refresh rejection', () => {
	it('ends the session promptly without retrying', async () => {
		refresh.mockRejectedValueOnce(invalidGrant());
		await expect(currentSession().getTokenInfo('auto')).rejects.toThrow();
		expect(stored.has(ALICE)).toBe(false);
		expect(get(session)).toBeNull();
		expect(diagnostics.reportOAuthDiagnostic).toHaveBeenCalledWith('session-refresh-rejected', {
			error: expect.any(Error),
			did: ALICE,
			storedSession: false,
		});
		// AUTH-22 のログインし直しの案内につながる。
		expect(sessionExpiry.expired).toBe(ALICE);
		await vi.advanceTimersByTimeAsync(REFRESH_RETRY_DELAYS_MS.at(-1)! * 2);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('reports a rejection that follows a transient failure separately (SEO-11)', async () => {
		refresh.mockRejectedValueOnce(networkFailure()).mockRejectedValueOnce(invalidGrant());
		await expect(currentSession().getTokenInfo('auto')).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(REFRESH_RETRY_DELAYS_MS[0]);
		expect(get(session)).toBeNull();
		expect(diagnostics.reportOAuthDiagnostic).toHaveBeenCalledWith('session-refresh-rejected', {
			error: expect.any(Error),
			did: ALICE,
			storedSession: false,
			failure: 'refresh-rejected-after-transient',
		});
		// 一時的な失敗のあとの拒否でも、同じ案内を出す。
		expect(sessionExpiry.expired).toBe(ALICE);
	});
});
