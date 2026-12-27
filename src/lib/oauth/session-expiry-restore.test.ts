import { OAuthResponseError, TokenRefreshError } from '@atproto/oauth-client-browser';
import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const oauth = vi.hoisted(() => ({ init: vi.fn(), restore: vi.fn(), hasStoredSession: vi.fn() }));
vi.mock('./client', async (importOriginal) => ({
	...(await importOriginal<typeof import('./client')>()),
	getOAuthClient: () => oauth,
}));
vi.mock('./diagnostics', async (importOriginal) => ({
	...(await importOriginal<typeof import('./diagnostics')>()),
	isTransientOAuthFailure: () => false,
	rememberOAuthSuccess: vi.fn(),
	reportOAuthDiagnostic: vi.fn(),
	requestPersistentOAuthStorage: vi.fn(),
}));

import { handleSessionDeleted, sessionExpiry } from './session-expiry.svelte';
import { initOAuth, oauthError, oauthReady, session, type OAuthSession } from './session.svelte';

const DID = 'did:plc:alice';

function refreshRejected(): TokenRefreshError {
	const response = new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
	const cause = new OAuthResponseError(response, { error: 'invalid_grant' });
	return new TokenRefreshError(DID, 'Refresh token rejected', { cause });
}

beforeEach(() => {
	vi.resetAllMocks();
	session.set(null);
	oauthReady.set(false);
	oauthError.set(null);
	sessionExpiry.expiredSinceLoad = false;
	sessionExpiry.clearExpired();
	const storage = new Map<string, string>([['nagi.did', DID]]);
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
});
afterEach(() => vi.unstubAllGlobals());

describe('restoring an expired session (AUTH-22)', () => {
	it('shows the expiry notice instead of the restore failure', async () => {
		const error = refreshRejected();
		oauth.init.mockResolvedValue(undefined);
		oauth.restore.mockImplementation(async () => {
			// ライブラリは保存したセッションを消してから、更新の失敗を投げる。
			handleSessionDeleted(DID, error);
			throw error;
		});
		await initOAuth();
		expect(sessionExpiry.expired).toBe(DID);
		expect(get(oauthError)).toBeNull();
		expect(get(oauthReady)).toBe(true);
	});

	it('keeps the classified restore failure for other errors', async () => {
		oauth.init.mockResolvedValue(undefined);
		oauth.restore.mockRejectedValue(new Error('boom'));
		await initOAuth();
		expect(sessionExpiry.expired).toBeNull();
		expect(get(oauthError)).toBeTruthy();
	});

	it('clears the notice once the account logs in again', async () => {
		sessionExpiry.markExpired(DID);
		oauth.init.mockResolvedValue({ session: { did: DID } as unknown as OAuthSession });
		await initOAuth();
		expect(sessionExpiry.expired).toBeNull();
	});
});
