import { afterEach, describe, expect, it, vi } from 'vitest';
import { arrangeProviders, loadProviders, ssoErrorKey } from './sso';

const provider = (id: string, name: string) => ({ provider: id, name, icon: id });

afterEach(() => vi.unstubAllGlobals());

describe('AUTH-15 external services', () => {
	it('puts Google, Discord and GitHub first and groups the rest', () => {
		const { featured, others } = arrangeProviders([
			provider('gitlab', 'GitLab'),
			provider('discord', 'Discord'),
			provider('github', 'GitHub'),
			provider('google', 'Google'),
		]);
		expect(featured.map(({ name }) => name)).toEqual(['Google', 'Discord', 'GitHub']);
		expect(others.map(({ name }) => name)).toEqual(['GitLab']);
	});

	it('treats a failed list as no services', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
		expect(await loadProviders()).toEqual([]);
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
		expect(await loadProviders()).toEqual([]);
	});

	it.each([
		['access_denied: The user denied the request', 'nagi.sso.errors.denied'],
		['Authorization request not found or expired', 'nagi.sso.errors.expired'],
		['Invalid or expired request_uri. Please start again', 'nagi.sso.errors.expired'],
		['SSO session expired or invalid', 'nagi.sso.errors.failed'],
		['Failed to exchange authorization code', 'nagi.sso.errors.failed'],
		['rate limited', 'nagi.errors.rateLimited'],
		['Database error', 'nagi.errors.generic'],
	])('explains %s', (message, key) => {
		expect(ssoErrorKey(message)).toBe(key);
	});
});
