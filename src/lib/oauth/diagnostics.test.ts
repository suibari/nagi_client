import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OAuthResponseError, TokenRefreshError } from '@atproto/oauth-client-browser';

const vercel = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@vercel/analytics', () => vercel);

import {
	classifyOAuthFailure,
	daysSinceAuthorized,
	forgetOAuthAuthorization,
	isTransientOAuthFailure,
	redactOAuthAnalyticsUrl,
	rememberOAuthAuthorization,
	reportOAuthDiagnostic,
} from './diagnostics';

const oauthResponse = (status: number, error?: string) =>
	new OAuthResponseError(new Response(null, { status }), error ? { error } : {});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	vercel.track.mockReset();
});

describe('classifyOAuthFailure', () => {
	it('separates transient network failures from permanent refresh rejection', () => {
		expect(classifyOAuthFailure(new TypeError('Failed to fetch'))).toBe('network');
		expect(classifyOAuthFailure(new TypeError('Cannot read properties of undefined'))).toBe(
			'unknown',
		);
		expect(classifyOAuthFailure(new Error('OAuth invalid_grant during refresh'))).toBe(
			'refresh-rejected',
		);
	});

	it('treats temporary server failures as transient and explicit rejection as final (AUTH-23)', () => {
		for (const status of [500, 502, 503, 429, 408]) {
			expect(classifyOAuthFailure(oauthResponse(status))).toBe('server-unavailable');
			expect(isTransientOAuthFailure(oauthResponse(status))).toBe(true);
		}
		// 識別子の解決などで包まれた応答の状態も見る。
		const wrapped = new Error('Failed to resolve identity', {
			cause: Object.assign(new Error('Service Unavailable'), { statusCode: 503 }),
		});
		expect(isTransientOAuthFailure(wrapped)).toBe(true);
		const rejected = new TokenRefreshError('did:plc:alice', 'The session was revoked', {
			cause: oauthResponse(400, 'invalid_grant'),
		});
		expect(classifyOAuthFailure(rejected)).toBe('refresh-rejected');
		expect(isTransientOAuthFailure(rejected)).toBe(false);
		expect(isTransientOAuthFailure(oauthResponse(400, 'invalid_request'))).toBe(false);
		expect(isTransientOAuthFailure(new TypeError('Failed to fetch'))).toBe(true);
	});

	it('recognizes missing browser storage and DPoP failures', () => {
		expect(classifyOAuthFailure(new Error('Session not found in session store'))).toBe(
			'storage-missing',
		);
		expect(classifyOAuthFailure(new Error('Invalid DPoP proof nonce'))).toBe('dpop');
	});
});

it('replaces the Vercel custom event URL and preserves pageview URLs', () => {
	vi.stubGlobal('location', new URL('https://nagi.suibari.com'));
	const url = 'https://nagi.suibari.com/profile/did:plc:private?code=secret#state';
	expect(redactOAuthAnalyticsUrl({ type: 'event', url })).toEqual({
		type: 'event',
		url: 'https://nagi.suibari.com/oauth',
	});
	const view = { type: 'pageview', url } as const;
	expect(redactOAuthAnalyticsUrl(view)).toBe(view);
});

describe('daysSinceAuthorized (SEO-14)', () => {
	const ALICE = 'did:plc:alice';
	const BOB = 'did:plc:bob';
	const DAY = 86_400_000;
	let storage: Map<string, string>;

	beforeEach(() => {
		storage = new Map();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => storage.set(key, value),
			removeItem: (key: string) => storage.delete(key),
		});
	});

	it('measures each account from its own full authorization, rounded down to 0.1 day', () => {
		const now = Date.UTC(2026, 11, 20);
		rememberOAuthAuthorization(ALICE, now - 13.56 * DAY);
		rememberOAuthAuthorization(BOB, now - 2 * DAY);
		expect(daysSinceAuthorized(ALICE, now)).toBe(13.5);
		expect(daysSinceAuthorized(BOB, now)).toBe(2);
	});

	it('restarts the count when the account authorizes again', () => {
		const now = Date.UTC(2026, 11, 20);
		rememberOAuthAuthorization(ALICE, now - 14 * DAY);
		rememberOAuthAuthorization(ALICE, now - DAY / 2);
		expect(daysSinceAuthorized(ALICE, now)).toBe(0.5);
	});

	it('returns null for unknown, forgotten, broken or future records', () => {
		const now = Date.UTC(2026, 11, 20);
		expect(daysSinceAuthorized(ALICE, now)).toBeNull();
		expect(daysSinceAuthorized(null, now)).toBeNull();
		rememberOAuthAuthorization(ALICE, now + DAY);
		expect(daysSinceAuthorized(ALICE, now)).toBeNull();
		rememberOAuthAuthorization(ALICE, now - DAY);
		rememberOAuthAuthorization(BOB, now - DAY);
		forgetOAuthAuthorization(ALICE);
		expect(daysSinceAuthorized(ALICE, now)).toBeNull();
		expect(daysSinceAuthorized(BOB, now)).toBe(1);
		forgetOAuthAuthorization(BOB);
		expect(storage.has('nagi.oauth.authorized-at')).toBe(false);
		storage.set('nagi.oauth.authorized-at', '{broken');
		expect(daysSinceAuthorized(ALICE, now)).toBeNull();
	});

	it('caps the value at 365 days', () => {
		const now = Date.UTC(2026, 11, 20);
		rememberOAuthAuthorization(ALICE, now - 500 * DAY);
		expect(daysSinceAuthorized(ALICE, now)).toBe(365);
	});

	it('keeps working when storage is unavailable', () => {
		vi.stubGlobal('localStorage', {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			},
			removeItem: () => {
				throw new Error('blocked');
			},
		});
		expect(() => rememberOAuthAuthorization(ALICE)).not.toThrow();
		expect(() => forgetOAuthAuthorization(ALICE)).not.toThrow();
		expect(daysSinceAuthorized(ALICE)).toBeNull();
	});

	it('sends only the elapsed days with OAuth diagnostics, never the DID or the time', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.useFakeTimers({ now: Date.UTC(2026, 11, 20) });
		try {
			rememberOAuthAuthorization(ALICE, Date.now() - 14.2 * DAY);
			reportOAuthDiagnostic('session-refresh-rejected', { did: ALICE });
			reportOAuthDiagnostic('restore-failed', { error: new Error('x') });
		} finally {
			vi.useRealTimers();
		}
		expect(vercel.track).toHaveBeenNthCalledWith(
			1,
			'oauth_session_refresh_rejected',
			expect.objectContaining({ failure: 'refresh-rejected', daysSinceAuthorized: 14.2 }),
		);
		expect(vercel.track).toHaveBeenNthCalledWith(
			2,
			'oauth_restore_failed',
			expect.objectContaining({ daysSinceAuthorized: null }),
		);
		expect(JSON.stringify(vercel.track.mock.calls)).not.toMatch(/did:plc|17\d{11}/);
	});

	it('keeps the elapsed days when the rejection follows a transient failure (AUTH-23)', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.useFakeTimers({ now: Date.UTC(2026, 11, 20) });
		try {
			rememberOAuthAuthorization(ALICE, Date.now() - 3 * DAY);
			reportOAuthDiagnostic('session-refresh-rejected', {
				did: ALICE,
				failure: 'refresh-rejected-after-transient',
			});
		} finally {
			vi.useRealTimers();
		}
		expect(vercel.track).toHaveBeenCalledWith(
			'oauth_session_refresh_rejected',
			expect.objectContaining({
				failure: 'refresh-rejected-after-transient',
				daysSinceAuthorized: 3,
			}),
		);
	});
});
