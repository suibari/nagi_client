import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as string[]);
const oauth = vi.hoisted(() => ({ forgetSession: vi.fn() }));
const push = vi.hoisted(() => ({ unsubscribeAccount: vi.fn() }));
vi.mock('./client', async (importOriginal) => ({
	...(await importOriginal<typeof import('./client')>()),
	getOAuthClient: () => oauth,
}));
vi.mock('$lib/notifications/push.svelte', () => push);
vi.mock('./diagnostics', () => ({
	isTransientOAuthFailure: () => false,
	rememberOAuthSuccess: vi.fn(),
	reportOAuthDiagnostic: vi.fn(),
	requestPersistentOAuthStorage: vi.fn(),
}));

import { registeredAccounts } from './accounts.svelte';
import {
	FORGET_ACCOUNT_STEP_TIMEOUT_MS,
	forgetAccount,
	session,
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
		expect(calls).toEqual([`push:${BOB}`, `revoke:${BOB}`]);
		expect(oauth.forgetSession).toHaveBeenCalledWith(BOB, FORGET_ACCOUNT_STEP_TIMEOUT_MS);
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
