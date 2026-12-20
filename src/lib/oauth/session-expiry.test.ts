import {
	OAuthResponseError,
	TokenRefreshError,
	TokenRevokedError,
} from '@atproto/oauth-client-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const DID = 'did:plc:alice';
let store: Record<string, string>;

beforeEach(() => {
	store = {};
	vi.resetModules();
	vi.stubGlobal('window', { addEventListener: () => undefined });
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => store[key] ?? null,
		setItem: (key: string, value: string) => {
			store[key] = value;
		},
		removeItem: (key: string) => {
			delete store[key];
		},
	});
});
afterEach(() => vi.unstubAllGlobals());

function refreshRejected(): TokenRefreshError {
	const response = new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
	const cause = new OAuthResponseError(response, { error: 'invalid_grant' });
	return new TokenRefreshError(DID, 'The session was deleted by another process', { cause });
}

describe('session expiry (AUTH-22)', () => {
	it('records an expiry only when the refresh is rejected', async () => {
		const { handleSessionDeleted, sessionExpiry } = await import('./session-expiry.svelte');
		handleSessionDeleted(DID, new TokenRevokedError(DID));
		handleSessionDeleted(DID, new Error('storage failed'));
		expect(sessionExpiry.expired).toBeNull();
		expect(sessionExpiry.expiredSinceLoad).toBe(false);

		handleSessionDeleted(DID, refreshRejected());
		expect(sessionExpiry.expired).toBe(DID);
		expect(sessionExpiry.expiredSinceLoad).toBe(true);
		expect(JSON.parse(store['nagi.oauth.expired'])).toEqual({ did: DID });
	});

	it('keeps the expiry across reloads until it is cleared', async () => {
		store['nagi.oauth.expired'] = JSON.stringify({ did: DID });
		const { sessionExpiry } = await import('./session-expiry.svelte');
		expect(sessionExpiry.expired).toBe(DID);
		expect(sessionExpiry.expiredSinceLoad).toBe(false);
		sessionExpiry.clearExpired();
		expect(sessionExpiry.expired).toBeNull();
		expect(store['nagi.oauth.expired']).toBeUndefined();
	});

	it('ignores a broken expiry record', async () => {
		store['nagi.oauth.expired'] = '{"did":42}';
		const { sessionExpiry } = await import('./session-expiry.svelte');
		expect(sessionExpiry.expired).toBeNull();
	});
});
