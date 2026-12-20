import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writable } from 'svelte/store';

type Installation = { recipientDid: string; installationId: string; capability: string };

const api = vi.hoisted(() => ({
	registerPushSubscription: vi.fn(),
	deletePushSubscription: vi.fn(),
	refreshPushSubscription: vi.fn(),
	deletePushInstallation: vi.fn(),
}));
const store = vi.hoisted(() => ({ installations: [] as Installation[] }));
const report = vi.hoisted(() => vi.fn());
const oauth = vi.hoisted(() => ({ session: undefined as unknown }));

vi.mock('$env/static/public', () => ({ PUBLIC_VAPID_KEY: 'AQAB' }));
vi.mock('$lib/api/appview', async () => {
	class ApiRequestError extends Error {
		constructor(
			public readonly status: number,
			public readonly code: string | undefined,
			message: string,
		) {
			super(message);
		}
	}
	return { ...api, ApiRequestError };
});
vi.mock('$lib/oauth/session.svelte', () => {
	oauth.session = writable<{ did: string } | null>(null);
	return { session: oauth.session };
});
vi.mock('$lib/i18n/i18n.svelte', () => ({ i18n: { locale: 'ja' } }));
vi.mock('./push-diagnostics', () => ({ reportPushDiagnostic: report }));
vi.mock('./push-installation', () => ({
	listPushInstallations: async () => [...store.installations],
	loadPushInstallation: async (did: string) =>
		store.installations.find((item) => item.recipientDid === did) ?? null,
	savePushInstallation: async (item: Installation) => {
		store.installations = [
			...store.installations.filter((entry) => entry.recipientDid !== item.recipientDid),
			item,
		];
	},
	clearPushInstallation: async (did: string) => {
		store.installations = store.installations.filter((item) => item.recipientDid !== did);
	},
	clearAllPushInstallations: async () => {
		store.installations = [];
	},
	createPushInstallation: (recipientDid: string) => ({
		recipientDid,
		installationId: 'installation',
		capability: 'capability',
	}),
}));

import { ApiRequestError } from '$lib/api/appview';
import { session } from '$lib/oauth/session.svelte';
import {
	disablePush,
	enablePush,
	refreshPushState,
	refreshPushWithCapability,
	unsubscribeAccount,
} from './push.svelte';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
let subscription: PushSubscription | null;
const subscribe = vi.fn();

function fakeSubscription(): PushSubscription {
	const sub = {
		endpoint: 'https://push.example/endpoint',
		toJSON: () => ({ keys: { p256dh: 'p256dh', auth: 'auth' } }),
		unsubscribe: vi.fn(async () => {
			subscription = null;
			return true;
		}),
	};
	return sub as unknown as PushSubscription;
}

function installation(recipientDid: string): Installation {
	return { recipientDid, installationId: `id-${recipientDid}`, capability: 'capability' };
}

beforeEach(() => {
	vi.resetAllMocks();
	for (const call of Object.values(api)) call.mockResolvedValue({});
	store.installations = [];
	subscription = null;
	subscribe.mockImplementation(async () => (subscription = fakeSubscription()));
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	vi.stubGlobal('window', { PushManager: class {}, Notification: class {} });
	vi.stubGlobal('Notification', {
		permission: 'granted',
		requestPermission: async () => 'granted',
	});
	vi.stubGlobal('navigator', {
		onLine: true,
		serviceWorker: {
			ready: Promise.resolve({
				pushManager: { getSubscription: async () => subscription, subscribe },
			}),
		},
	});
	session.set({ did: ALICE } as never);
});

afterEach(() => {
	session.set(null);
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('Push state transitions (SEO-15)', () => {
	it('reports a new subscription once AppView registration succeeds', async () => {
		expect(await enablePush()).toBe(true);
		expect(report.mock.calls).toEqual([[{ event: 'subscribed', created: true }]]);
	});

	it('reports a reused browser subscription as not created', async () => {
		subscription = fakeSubscription();
		await enablePush();
		expect(report).toHaveBeenCalledWith({ event: 'subscribed', created: false });
	});

	it('does not report a subscription that AppView did not register', async () => {
		api.registerPushSubscription.mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await enablePush()).toBe(false);
		expect(report).not.toHaveBeenCalled();
	});

	it('reports turning Push off in settings', async () => {
		subscription = fakeSubscription();
		store.installations = [installation(ALICE)];
		await disablePush();
		expect(report.mock.calls).toEqual([[{ event: 'unsubscribed', trigger: 'settings' }]]);
	});

	it('reports a lost browser subscription before unregistering the accounts', async () => {
		store.installations = [installation(ALICE), installation(BOB)];
		api.deletePushInstallation.mockImplementation(async () => {
			expect(report).toHaveBeenCalledOnce();
		});
		await refreshPushState({ force: true });
		expect(report.mock.calls).toEqual([[{ event: 'subscription-lost', installations: 2 }]]);
		expect(api.deletePushInstallation).toHaveBeenCalledTimes(2);
	});

	it('does not report a loss on a device that never registered', async () => {
		await refreshPushState({ force: true });
		expect(report).not.toHaveBeenCalled();
	});

	it('reports AppView rejecting the capability as a server-side invalidation', async () => {
		subscription = fakeSubscription();
		store.installations = [installation(ALICE)];
		api.refreshPushSubscription.mockRejectedValue(
			new ApiRequestError(401, 'invalid_capability', 'Push installation is no longer valid'),
		);
		await expect(refreshPushWithCapability()).rejects.toThrow();
		expect(report.mock.calls).toEqual([[{ event: 'server-invalidated' }]]);
	});

	it('does not treat other capability refresh failures as invalidation', async () => {
		subscription = fakeSubscription();
		store.installations = [installation(ALICE)];
		api.refreshPushSubscription.mockRejectedValue(new TypeError('Failed to fetch'));
		await expect(refreshPushWithCapability()).rejects.toThrow();
		expect(report).not.toHaveBeenCalled();
	});

	it('reports removing the last account only when the browser subscription goes away', async () => {
		subscription = fakeSubscription();
		store.installations = [installation(ALICE), installation(BOB)];
		await unsubscribeAccount(BOB, 'account_removed');
		expect(report).not.toHaveBeenCalled();
		await unsubscribeAccount(ALICE, 'sign_out');
		expect(report.mock.calls).toEqual([[{ event: 'unsubscribed', trigger: 'account_removed' }]]);
	});
});
