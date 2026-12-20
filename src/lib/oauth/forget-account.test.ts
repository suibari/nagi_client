import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as string[]);
const oauth = vi.hoisted(() => ({ forgetSession: vi.fn(), signOutSession: vi.fn() }));
const push = vi.hoisted(() => ({ unsubscribeAccount: vi.fn() }));
const diagnostics = vi.hoisted(() => ({ forgetOAuthAuthorization: vi.fn() }));
vi.mock('./client', async (importOriginal) => ({
	...(await importOriginal<typeof import('./client')>()),
	getOAuthClient: () => oauth,
}));
vi.mock('$lib/notifications/push.svelte', () => push);
vi.mock('./diagnostics', () => ({
	forgetOAuthAuthorization: diagnostics.forgetOAuthAuthorization,
	isTransientOAuthFailure: () => false,
	rememberOAuthAuthorization: vi.fn(),
	rememberOAuthSuccess: vi.fn(),
	reportOAuthDiagnostic: vi.fn(),
	requestPersistentOAuthStorage: vi.fn(),
}));

import { loadPushIntent, savePushIntent } from '$lib/notifications/push-intent';
import { registeredAccounts } from './accounts.svelte';
import {
	FORGET_ACCOUNT_STEP_TIMEOUT_MS,
	forgetAccount,
	session,
	signOut,
	type OAuthSession,
} from './session.svelte';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
let storage: Map<string, string>;

beforeEach(() => {
	vi.resetAllMocks();
	calls.length = 0;
	storage = new Map();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	push.unsubscribeAccount.mockImplementation(async (did: string) => {
		calls.push(`push:${did}`);
	});
	oauth.forgetSession.mockImplementation(async (did: string) => {
		calls.push(`revoke:${did}`);
	});
	diagnostics.forgetOAuthAuthorization.mockImplementation((did: string) => {
		calls.push(`authorized-at:${did}`);
	});
	session.set({ did: ALICE } as unknown as OAuthSession);
	for (const did of [ALICE, BOB]) registeredAccounts.remember({ did });
});
afterEach(() => {
	session.set(null);
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

const listed = () => registeredAccounts.list.map((account) => account.did);

describe('forgetAccount', () => {
	it('never removes the account in use', async () => {
		await forgetAccount(ALICE);
		expect(listed()).toEqual([ALICE, BOB]);
		expect(push.unsubscribeAccount).not.toHaveBeenCalled();
		expect(oauth.forgetSession).not.toHaveBeenCalled();
	});

	it('removes another account, then unregisters its Push before revoking its session', async () => {
		await forgetAccount(BOB);
		expect(listed()).toEqual([ALICE]);
		expect(calls).toEqual([`push:${BOB}`, `revoke:${BOB}`, `authorized-at:${BOB}`]);
		expect(push.unsubscribeAccount).toHaveBeenCalledWith(BOB, 'account_removed');
		expect(oauth.forgetSession).toHaveBeenCalledWith(BOB, FORGET_ACCOUNT_STEP_TIMEOUT_MS);
	});

	it('forgets the Push intent of the removed account only (NOTIFY-15)', async () => {
		savePushIntent(ALICE, 'on');
		savePushIntent(BOB, 'on');
		await forgetAccount(BOB);
		expect(loadPushIntent(BOB)).toBeNull();
		expect(loadPushIntent(ALICE)).toBe('on');
	});

	it('removes the account from the list before the cleanup finishes', async () => {
		push.unsubscribeAccount.mockReturnValue(new Promise(() => undefined));
		void forgetAccount(BOB);
		expect(listed()).toEqual([ALICE]);
	});

	it('still removes the account when Push and revoke fail', async () => {
		push.unsubscribeAccount.mockRejectedValue(new Error('push failed'));
		oauth.forgetSession.mockRejectedValue(new Error('revoke failed'));
		await expect(forgetAccount(BOB)).resolves.toBeUndefined();
		expect(listed()).toEqual([ALICE]);
		expect(oauth.forgetSession).toHaveBeenCalledOnce();
		expect(diagnostics.forgetOAuthAuthorization).toHaveBeenCalledWith(BOB);
	});

	it('moves on to revoking when the Push server does not answer', async () => {
		vi.useFakeTimers();
		push.unsubscribeAccount.mockReturnValue(new Promise(() => undefined));
		const done = forgetAccount(BOB);
		await vi.advanceTimersByTimeAsync(FORGET_ACCOUNT_STEP_TIMEOUT_MS);
		await done;
		expect(oauth.forgetSession).toHaveBeenCalledWith(BOB, FORGET_ACCOUNT_STEP_TIMEOUT_MS);
	});

	it('clears the restore marker only when it points at the removed account', async () => {
		storage.set('nagi.did', BOB);
		await forgetAccount(BOB);
		expect(storage.has('nagi.did')).toBe(false);
	});
});

describe('signOut', () => {
	it('forgets the authorization time only after the session end has been reported', async () => {
		oauth.signOutSession.mockImplementation(async () => {
			calls.push('sign-out');
		});
		await signOut();
		expect(calls).toEqual([`push:${ALICE}`, 'sign-out', `authorized-at:${ALICE}`]);
	});

	it('forgets the authorization time even when revoking fails', async () => {
		oauth.signOutSession.mockRejectedValue(new Error('revoke failed'));
		await expect(signOut()).rejects.toThrow('revoke failed');
		expect(diagnostics.forgetOAuthAuthorization).toHaveBeenCalledWith(ALICE);
	});

	it.each([
		['manual', 'sign_out'],
		['data-deletion', 'data_deletion'],
	] as const)('%s では Push の解除理由に %s を送る（NOTIFY-14）', async (reason, pushReason) => {
		await signOut(reason);
		expect(push.unsubscribeAccount).toHaveBeenCalledWith(ALICE, pushReason);
	});
});
