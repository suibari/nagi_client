import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifyOAuthFailure, redactOAuthAnalyticsUrl } from './diagnostics';

afterEach(() => vi.unstubAllGlobals());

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
