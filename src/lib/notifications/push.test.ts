import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writable } from 'svelte/store';

const api = vi.hoisted(() => ({
	registerPushSubscription: vi.fn(),
	deletePushSubscription: vi.fn(),
	refreshPushSubscription: vi.fn(),
	deletePushInstallation: vi.fn(),
}));
const oauth = vi.hoisted(() => ({ session: null as unknown }));
const diagnostics = vi.hoisted(() => ({ reportPushDiagnostic: vi.fn() }));
const installations = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock('$env/static/public', () => ({ PUBLIC_VAPID_KEY: 'BAAA' }));
vi.mock('$lib/api/appview', () => ({ ApiRequestError: class extends Error {}, ...api }));
vi.mock('$lib/oauth/session.svelte', async () => {
	const { writable } = await import('svelte/store');
	oauth.session = writable<{ did: string } | null>(null);
	return { session: oauth.session };
});
vi.mock('$lib/i18n/i18n.svelte', () => ({ i18n: { locale: 'ja' } }));
vi.mock('./push-diagnostics', () => diagnostics);
vi.mock('./push-installation', () => ({
	clearAllPushInstallations: vi.fn(async () => undefined),
	clearPushInstallation: vi.fn(async () => undefined),
	createPushInstallation: (recipientDid: string) => ({
		installationId: 'installation',
		capability: 'capability',
		recipientDid,
	}),
	listPushInstallations: installations.list,
	loadPushInstallation: vi.fn(async () => null),
	savePushInstallation: vi.fn(async () => undefined),
}));

const { pushState, refreshPushState, enablePush, disablePush } = await import('./push.svelte');
const { loadPushIntent, savePushIntent } = await import('./push-intent');
const { loadPushDisableRecord, savePushDisableRecord } = await import('./push-disable-reason');

const DID = 'did:plc:alice';
const store = new Map<string, string>();
let subscription: PushSubscription | null;
let permission: NotificationPermission;
const pushManager = {
	getSubscription: vi.fn(async () => subscription),
	subscribe: vi.fn(async () => {
		subscription = fakeSubscription();
		return subscription;
	}),
};
const requestPermission = vi.fn(async () => permission);

function fakeSubscription(): PushSubscription {
	const sub = {
		endpoint: 'https://push.example/1',
		toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
		unsubscribe: vi.fn(async () => {
			subscription = null;
			return true;
		}),
	};
	return sub as unknown as PushSubscription;
}

function signIn(did: string | null) {
	(oauth.session as ReturnType<typeof writable<{ did: string } | null>>).set(did ? { did } : null);
}

beforeEach(() => {
	store.clear();
	vi.clearAllMocks();
	subscription = null;
	permission = 'granted';
	installations.list.mockResolvedValue([]);
	api.registerPushSubscription.mockResolvedValue(undefined);
	api.deletePushInstallation.mockResolvedValue(undefined);
	api.deletePushSubscription.mockResolvedValue(undefined);
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => store.get(key) ?? null,
		setItem: (key: string, value: string) => store.set(key, value),
		removeItem: (key: string) => store.delete(key),
	});
	vi.stubGlobal('window', { PushManager: class {}, Notification: class {} });
	vi.stubGlobal('navigator', {
		onLine: true,
		serviceWorker: { ready: Promise.resolve({ pushManager }) },
	});
	vi.stubGlobal('Notification', {
		get permission() {
			return permission;
		},
		requestPermission,
	});
	vi.stubGlobal('PushManager', class {});
	signIn(DID);
});

describe('push intent repair (NOTIFY-16)', () => {
	it('resubscribes without a permission prompt when the subscription disappeared', async () => {
		savePushIntent(DID, 'on');
		await refreshPushState({ force: true });
		expect(requestPermission).not.toHaveBeenCalled();
		expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
		expect(api.registerPushSubscription).toHaveBeenCalledWith(
			expect.objectContaining({ recipientDid: DID, endpoint: 'https://push.example/1' }),
		);
		expect(pushState.browserSubscribed).toBe(true);
		expect(pushState.registered).toBe(true);
	});

	it('turns back on after logging out and in again', async () => {
		const { unsubscribeAccount } = await import('./push.svelte');
		await enablePush();
		expect(subscription).not.toBeNull();
		await unsubscribeAccount(DID, 'sign_out');
		signIn(null);
		expect(subscription).toBeNull();
		expect(loadPushIntent(DID)).toBe('on');

		signIn(DID);
		await refreshPushState({ force: true });
		expect(subscription).not.toBeNull();
		expect(pushState.browserSubscribed).toBe(true);
	});

	it('does not resubscribe a device that was explicitly turned off', async () => {
		await enablePush();
		await disablePush();
		expect(subscription).toBeNull();
		expect(loadPushIntent(DID)).toBe('off');

		await refreshPushState({ force: true });
		expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
		expect(subscription).toBeNull();
		expect(pushState.browserSubscribed).toBe(false);
	});

	it('keeps the intent off even when unregistering on the server fails', async () => {
		await enablePush();
		api.deletePushInstallation.mockRejectedValue(new TypeError('offline'));
		await disablePush();
		expect(loadPushIntent(DID)).toBe('off');
		await refreshPushState({ force: true });
		expect(subscription).toBeNull();
	});

	it('does not subscribe an account that never turned push on', async () => {
		await refreshPushState({ force: true });
		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(pushState.intentOn).toBe(false);
	});

	it('does not ask for permission again when it was revoked', async () => {
		savePushIntent(DID, 'on');
		for (const revoked of ['default', 'denied'] as const) {
			permission = revoked;
			await refreshPushState({ force: true });
			expect(requestPermission).not.toHaveBeenCalled();
			expect(pushManager.subscribe).not.toHaveBeenCalled();
			expect(pushState.intentOn).toBe(true);
			expect(pushState.browserSubscribed).toBe(false);
			expect(pushState.permission).toBe(revoked);
		}
		expect(loadPushIntent(DID)).toBe('on');
	});

	it('keeps the intent when resubscribing fails, to retry next time', async () => {
		savePushIntent(DID, 'on');
		pushManager.subscribe.mockRejectedValueOnce(new Error('push service unavailable'));
		await refreshPushState({ force: true });
		expect(pushState.browserSubscribed).toBe(false);
		expect(pushState.error).toBe('registration-failed');
		expect(loadPushIntent(DID)).toBe('on');
	});

	it('records the intent for devices that subscribed before it was stored', async () => {
		subscription = fakeSubscription();
		await refreshPushState({ force: true });
		expect(loadPushIntent(DID)).toBe('on');
	});

	it('records the lost subscription before repairing it, then clears the record (NOTIFY-14)', async () => {
		savePushIntent(DID, 'on');
		const lost = { installationId: 'old', capability: 'old', recipientDid: DID };
		installations.list.mockResolvedValueOnce([lost]);
		api.registerPushSubscription.mockImplementation(async () => {
			// 修復の登録より前に、消えた購読の診断・記録・理由付きの解除が済んでいる。
			expect(diagnostics.reportPushDiagnostic).toHaveBeenCalledWith({
				event: 'subscription-lost',
				installations: 1,
			});
			expect(loadPushDisableRecord()?.reason).toBe('subscription_lost');
			expect(api.deletePushInstallation).toHaveBeenCalledWith(lost, 'subscription_lost');
		});
		await refreshPushState({ force: true });
		expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
		expect(pushState.browserSubscribed).toBe(true);
		expect(loadPushDisableRecord()).toBeNull();
	});

	it('records permission_revoked and does not repair while permission is missing', async () => {
		savePushIntent(DID, 'on');
		permission = 'denied';
		installations.list.mockResolvedValueOnce([
			{ installationId: 'old', capability: 'old', recipientDid: DID },
		]);
		await refreshPushState({ force: true });
		expect(loadPushDisableRecord()?.reason).toBe('permission_revoked');
		expect(pushManager.subscribe).not.toHaveBeenCalled();
	});

	it('repairs even when an earlier explicit_unsubscribe record is left over', async () => {
		// オフの後にオンにして、登録だけ失敗した端末。記録は登録の成功まで残る。
		savePushDisableRecord('explicit_unsubscribe');
		savePushIntent(DID, 'on');
		await refreshPushState({ force: true });
		expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
		expect(pushState.registered).toBe(true);
		expect(loadPushDisableRecord()).toBeNull();
	});

	describe('push_subscription_repaired (SEO-15)', () => {
		const repaired = () =>
			diagnostics.reportPushDiagnostic.mock.calls.filter(
				([item]) => item.event === 'subscription-repaired',
			);

		it('is sent once with no detail after resubscribing and registering', async () => {
			savePushIntent(DID, 'on');
			api.registerPushSubscription.mockImplementation(async () => {
				expect(repaired()).toEqual([]);
			});
			await refreshPushState({ force: true });
			expect(repaired()).toEqual([[{ event: 'subscription-repaired' }]]);
		});

		it('is not sent when registering after resubscribing fails', async () => {
			savePushIntent(DID, 'on');
			api.registerPushSubscription.mockRejectedValue(new TypeError('offline'));
			await refreshPushState({ force: true });
			expect(pushManager.subscribe).toHaveBeenCalledTimes(1);
			expect(repaired()).toEqual([]);
		});

		it('is not sent when resubscribing fails', async () => {
			savePushIntent(DID, 'on');
			pushManager.subscribe.mockRejectedValueOnce(new Error('push service unavailable'));
			await refreshPushState({ force: true });
			expect(repaired()).toEqual([]);
		});

		it('is not sent when the subscription was still there', async () => {
			subscription = fakeSubscription();
			savePushIntent(DID, 'on');
			await refreshPushState({ force: true });
			expect(api.registerPushSubscription).toHaveBeenCalledTimes(1);
			expect(repaired()).toEqual([]);
		});

		it('is not sent when nothing is repaired', async () => {
			savePushIntent(DID, 'on');
			permission = 'denied';
			await refreshPushState({ force: true });
			expect(repaired()).toEqual([]);
		});
	});
});
