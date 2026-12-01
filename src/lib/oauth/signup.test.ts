import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const oauth = vi.hoisted(() => ({ init: vi.fn(), restore: vi.fn(), signIn: vi.fn() }));
vi.mock('./client', async (importOriginal) => ({
	...(await importOriginal<typeof import('./client')>()),
	getOAuthClient: () => oauth,
}));
vi.mock('$lib/analytics/umami', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/analytics/umami')>()),
	trackSignupEvent: vi.fn(),
}));
vi.mock('./diagnostics', () => ({
	isTransientOAuthFailure: () => false,
	rememberOAuthSuccess: vi.fn(),
	reportOAuthDiagnostic: vi.fn(),
	requestPersistentOAuthStorage: vi.fn(),
}));

import { BLUESKY_ENTRYWAY_URL, createSignupOAuthState } from './client';
import { trackSignupEvent } from '$lib/analytics/umami';
import {
	consumeSignupCallback,
	initOAuth,
	oauthReady,
	session,
	signIn,
	signUp,
	type OAuthSession,
} from './session.svelte';

const makeAccount = () => ({ did: 'did:plc:signup' }) as unknown as OAuthSession;
const account = makeAccount();

beforeEach(() => {
	vi.resetAllMocks();
	session.set(null);
	oauthReady.set(false);
	vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

describe('registration OAuth', () => {
	it('marks both login-page paths for a confirmed guest and leaves other callers unmarked', async () => {
		oauthReady.set(true);
		await signUp({ crosspost: true });
		await signIn('alice.example', {}, { ctaPageType: 'home' });
		await signIn('alice.example', { refreshPermissions: true });
		await signIn('alice.example');
		expect(oauth.signIn).toHaveBeenNthCalledWith(
			1,
			BLUESKY_ENTRYWAY_URL,
			expect.objectContaining({
				state: 'nagi-auth:create_account:unattributed',
				ui_locales: expect.any(String),
			}),
		);
		expect(oauth.signIn).toHaveBeenNthCalledWith(
			2,
			'alice.example',
			expect.objectContaining({ state: 'nagi-auth:existing_account:home' }),
		);
		expect(oauth.signIn.mock.calls[2]).toEqual([
			'alice.example',
			{ scope: expect.any(String), prompt: 'consent' },
		]);
		expect(oauth.signIn.mock.calls[3]).toEqual(['alice.example', { scope: expect.any(String) }]);
		expect(vi.mocked(trackSignupEvent).mock.calls).toEqual([
			['signup_auth_submit', '/login', undefined, 'create_account'],
			['signup_auth_submit', '/login', 'home', 'existing_account'],
		]);
	});

	it('stores the fixed CTA page type in the SDK application state and consumes it on callback', async () => {
		oauthReady.set(true);
		await signUp({}, 'thread_detail');
		const { state } = oauth.signIn.mock.calls[0][1];
		expect(state).toBe('nagi-auth:create_account:thread_detail');
		oauth.init.mockResolvedValue({ session: account, state });
		await initOAuth();
		expect(trackSignupEvent).toHaveBeenLastCalledWith(
			'signup_oauth_success',
			'/oauth/callback',
			'thread_detail',
			'create_account',
		);
		expect(consumeSignupCallback(account)).toEqual({
			authPath: 'create_account',
			ctaPageType: 'thread_detail',
		});
		expect(consumeSignupCallback(account)).toBeUndefined();
	});

	it.each([
		'nagi-signup:unknown',
		'nagi-auth:unknown:home',
		'nagi-auth:existing_account:unknown',
		'nagi-auth:existing_account:home:extra',
		'nagi-auth:existing_account',
	])('ignores unrecognized application state %s', async (state) => {
		oauth.init.mockResolvedValue({ session: account, state });
		await initOAuth();
		expect(consumeSignupCallback(account)).toBeUndefined();
		expect(get(session)).toBe(account);
		expect(trackSignupEvent).not.toHaveBeenCalled();
	});

	it('uses unattributed when given an unrecognized CTA page type', () => {
		expect(
			createSignupOAuthState('create_account', '/thread/did:plc:private?token=abc' as never),
		).toBe('nagi-auth:create_account:unattributed');
	});

	it.each([false, true])(
		'does not mark either path when guest status is unconfirmed or authenticated (ready=%s)',
		async (ready) => {
			oauthReady.set(ready);
			if (ready) session.set(account);
			await signUp();
			await signIn('alice.example', {}, {});
			for (const [, options] of oauth.signIn.mock.calls)
				expect(options).not.toHaveProperty('state');
			expect(trackSignupEvent).not.toHaveBeenCalled();
		},
	);

	it.each([
		['nagi-signup', 'unattributed'],
		['nagi-signup:thread_detail', 'thread_detail'],
	])('consumes legacy state %s only once for the callback session', async (state, ctaPageType) => {
		oauth.init.mockResolvedValue({ session: account, state });
		await initOAuth();
		expect(consumeSignupCallback(makeAccount())).toBeUndefined();
		expect(consumeSignupCallback(account)).toEqual({
			authPath: 'create_account',
			ctaPageType,
			legacy: true,
		});
		expect(consumeSignupCallback(account)).toBeUndefined();
		expect(trackSignupEvent).not.toHaveBeenCalled();
	});

	it('ignores restored and ordinary callback sessions', async () => {
		oauth.init.mockResolvedValueOnce({ session: account }).mockResolvedValueOnce({
			session: account,
			state: null,
		});
		await initOAuth();
		expect(consumeSignupCallback(account)).toBeUndefined();
		expect(trackSignupEvent).not.toHaveBeenCalled();
		await initOAuth();
		expect(consumeSignupCallback(account)).toBeUndefined();
		expect(trackSignupEvent).not.toHaveBeenCalled();
	});

	it('ignores failed and replayed callbacks', async () => {
		oauth.init
			.mockRejectedValueOnce(new Error('OAuth cancelled'))
			.mockRejectedValueOnce(new Error('Unknown authorization session'));
		await initOAuth();
		await initOAuth();
		expect(consumeSignupCallback(account)).toBeUndefined();
	});
});
