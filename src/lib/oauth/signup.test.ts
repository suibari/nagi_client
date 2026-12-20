import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const oauth = vi.hoisted(() => ({
	init: vi.fn(),
	restore: vi.fn(),
	signIn: vi.fn(),
	oauthResolver: { resolveIdentity: vi.fn() },
}));
vi.mock('./client', async (importOriginal) => ({
	...(await importOriginal<typeof import('./client')>()),
	getOAuthClient: () => oauth,
}));
vi.mock('$lib/analytics/umami', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/analytics/umami')>()),
	trackSignupEvent: vi.fn(),
}));
vi.mock('./diagnostics', () => ({
	forgetOAuthAuthorization: vi.fn(),
	isTransientOAuthFailure: () => false,
	rememberOAuthAuthorization: vi.fn(),
	rememberOAuthSuccess: vi.fn(),
	reportOAuthDiagnostic: vi.fn(),
	requestPersistentOAuthStorage: vi.fn(),
}));

import { PRIVATE_SPACE_SCOPE, createSignupOAuthState } from './client';
import { BLUESKY_ENTRYWAY_URL, NAGI_SIGNUP_URL } from './signup-hosts';
import { trackSignupEvent } from '$lib/analytics/umami';
import { rememberPrivateSpace } from '$lib/private-space/remembered';
import {
	consumePrivateSpaceMigrationCallback,
	consumeSignupCallback,
	initOAuth,
	oauthReady,
	session,
	signIn,
	signUp,
	type OAuthSession,
} from './session.svelte';

const makeAccount = (did = 'did:plc:signup') => ({ did }) as unknown as OAuthSession;
const account = makeAccount();

beforeEach(() => {
	vi.resetAllMocks();
	session.set(null);
	oauthReady.set(false);
	const storage = new Map<string, string>();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
	});
});

describe('private-space OAuth', () => {
	it('requests the remembered permission only for the resolved account', async () => {
		const other = 'did:plc:other';
		rememberPrivateSpace(account.did, true);
		oauth.oauthResolver.resolveIdentity
			.mockResolvedValueOnce({ did: other })
			.mockResolvedValueOnce({ did: account.did });
		await signIn('other.example', {}, {});
		await signUp('bluesky');
		await signIn('owner.example', {}, {});
		const [, , [identifier, options]] = oauth.signIn.mock.calls;
		expect(identifier).toBe(account.did);
		expect(options.scope.split(' ')).toContain(PRIVATE_SPACE_SCOPE);
		for (const [, { scope }] of oauth.signIn.mock.calls.slice(0, 2))
			expect(scope.split(' ')).not.toContain(PRIVATE_SPACE_SCOPE);
	});

	it('resumes the authorized migration once for the initiating account', async () => {
		await signIn(account.did, {
			privateSpace: true,
			privateSpaceMigration: true,
			refreshPermissions: true,
		});
		const [, { state }] = oauth.signIn.mock.calls[0];
		const otherAccount = makeAccount('did:plc:other');
		oauth.init
			.mockResolvedValueOnce({ session: otherAccount, state })
			.mockResolvedValueOnce({ session: account })
			.mockResolvedValueOnce({ session: account, state });
		await initOAuth();
		expect(consumePrivateSpaceMigrationCallback(otherAccount)).toBe(false);
		await initOAuth();
		expect(consumePrivateSpaceMigrationCallback(account)).toBe(false);
		await initOAuth();
		expect(consumePrivateSpaceMigrationCallback(account)).toBe(true);
		expect(consumePrivateSpaceMigrationCallback(account)).toBe(false);
	});
});
afterEach(() => vi.unstubAllGlobals());

describe('registration OAuth', () => {
	it('marks both login-page paths for a confirmed guest and leaves other callers unmarked', async () => {
		oauthReady.set(true);
		await signUp('bluesky', { crosspost: true });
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
		// 認可の開始は打ち切りの signal を渡す（AUTH-20）。
		expect(oauth.signIn.mock.calls[2]).toEqual([
			'alice.example',
			{ scope: expect.any(String), prompt: 'consent', signal: expect.any(AbortSignal) },
		]);
		expect(oauth.signIn.mock.calls[3]).toEqual([
			'alice.example',
			{ scope: expect.any(String), signal: expect.any(AbortSignal) },
		]);
		expect(vi.mocked(trackSignupEvent).mock.calls).toEqual([
			['signup_auth_submit', '/login', undefined, 'create_account'],
			['signup_auth_submit', '/login', 'home', 'existing_account'],
		]);
	});

	it('opens registration at the chosen host with the same scopes', async () => {
		oauthReady.set(true);
		await signUp('nagi', { crosspost: true }, 'home');
		await signUp('bluesky', { crosspost: true }, 'home');
		const [[nagiUrl, nagi], [blueskyUrl, bluesky]] = oauth.signIn.mock.calls;
		expect(nagiUrl).toBe(NAGI_SIGNUP_URL);
		expect(nagi).toEqual({ ...bluesky, prompt: 'create', signal: expect.any(AbortSignal) });
		expect(blueskyUrl).toBe(BLUESKY_ENTRYWAY_URL);
		expect(bluesky).not.toHaveProperty('prompt');
	});

	it('stores the fixed CTA page type in the SDK application state and consumes it on callback', async () => {
		oauthReady.set(true);
		await signUp('bluesky', {}, 'thread_detail');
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
			await signUp('bluesky');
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
