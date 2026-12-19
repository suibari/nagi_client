import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let store: Record<string, string>;
let storageListener: ((event: { key: string | null; newValue: string | null }) => void) | undefined;

beforeEach(() => {
	store = {};
	storageListener = undefined;
	vi.resetModules();
	vi.stubGlobal('window', {
		addEventListener: (type: string, listener: typeof storageListener) => {
			if (type === 'storage') storageListener = listener;
		},
	});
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

describe('registeredAccounts', () => {
	it('adds accounts once and keeps known profile fields on partial updates', async () => {
		const { registeredAccounts } = await import('./accounts.svelte');
		registeredAccounts.remember({ did: 'did:plc:alice' });
		registeredAccounts.remember({ did: 'did:plc:alice', handle: 'alice.test', avatar: 'a.png' });
		registeredAccounts.remember({ did: 'did:plc:bob' });
		registeredAccounts.remember({ did: 'did:plc:alice' });
		expect(registeredAccounts.list).toEqual([
			{ did: 'did:plc:alice', handle: 'alice.test', avatar: 'a.png' },
			{ did: 'did:plc:bob' },
		]);
		expect(registeredAccounts.has('did:plc:bob')).toBe(true);
	});

	it('forgets only the account that logged out', async () => {
		const { registeredAccounts } = await import('./accounts.svelte');
		registeredAccounts.remember({ did: 'did:plc:alice' });
		registeredAccounts.remember({ did: 'did:plc:bob' });
		registeredAccounts.forget('did:plc:alice');
		expect(registeredAccounts.list.map((item) => item.did)).toEqual(['did:plc:bob']);
	});

	it('removes an account from this device and keeps the rest in order', async () => {
		const { registeredAccounts } = await import('./accounts.svelte');
		registeredAccounts.remember({ did: 'did:plc:alice' });
		registeredAccounts.remember({ did: 'did:plc:bob', handle: 'bob.test' });
		registeredAccounts.remember({ did: 'did:plc:carol' });
		registeredAccounts.forget('did:plc:bob');
		registeredAccounts.forget('did:plc:unknown');
		expect(registeredAccounts.list.map((item) => item.did)).toEqual([
			'did:plc:alice',
			'did:plc:carol',
		]);
		expect(JSON.parse(store['nagi.accounts'])).toEqual([
			{ did: 'did:plc:alice' },
			{ did: 'did:plc:carol' },
		]);
		expect(registeredAccounts.has('did:plc:bob')).toBe(false);
	});

	it('follows removals made in another tab', async () => {
		const { registeredAccounts } = await import('./accounts.svelte');
		registeredAccounts.remember({ did: 'did:plc:alice' });
		registeredAccounts.remember({ did: 'did:plc:bob' });
		storageListener?.({
			key: 'nagi.accounts',
			newValue: JSON.stringify([{ did: 'did:plc:alice' }]),
		});
		expect(registeredAccounts.list.map((item) => item.did)).toEqual(['did:plc:alice']);
		storageListener?.({ key: 'other', newValue: '[]' });
		expect(registeredAccounts.list.map((item) => item.did)).toEqual(['did:plc:alice']);
	});

	it('ignores broken or duplicated stored entries', async () => {
		store['nagi.accounts'] = JSON.stringify([
			{ did: 'did:plc:alice', handle: 1 },
			{ did: 'did:plc:alice' },
			{ did: 'not-a-did' },
			null,
		]);
		const { registeredAccounts } = await import('./accounts.svelte');
		expect(registeredAccounts.list).toEqual([{ did: 'did:plc:alice' }]);
	});
});
