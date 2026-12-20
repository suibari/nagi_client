import { writable } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PushInstallationCredential } from './push-installation';
import { urlBase64ToUint8Array } from './push-key';

const CURRENT_KEY = 'BAECAwQ';
const OLD_KEY = 'BAkICgs';
const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';

const api = vi.hoisted(() => ({
	registerPushSubscription: vi.fn(),
	refreshPushSubscription: vi.fn(),
	deletePushSubscription: vi.fn(),
	deletePushInstallation: vi.fn(),
}));
const store = vi.hoisted(() => ({
	listPushInstallations: vi.fn(),
	loadPushInstallation: vi.fn(),
	savePushInstallation: vi.fn(),
	clearPushInstallation: vi.fn(),
	clearAllPushInstallations: vi.fn(),
	createPushInstallation: vi.fn(),
}));
vi.mock('$env/static/public', () => ({ PUBLIC_VAPID_KEY: 'BAECAwQ' }));
vi.mock('$lib/api/appview', () => ({ ...api, ApiRequestError: class extends Error {} }));
vi.mock('$lib/oauth/session.svelte', () => ({ session: writable({ did: 'did:plc:alice' }) }));
vi.mock('$lib/i18n/i18n.svelte', () => ({ i18n: { locale: 'ja' } }));
vi.mock('./push-installation', () => store);
vi.mock('./push-diagnostics', () => ({ reportPushDiagnostic: vi.fn() }));

import { enablePush, pushState, refreshPushState, refreshPushWithCapability } from './push.svelte';
import { loadPushIntent, savePushIntent } from './push-intent';

const installation = (did: string): PushInstallationCredential => ({
	installationId: `install-${did}`,
	capability: `capability-${did}`,
	recipientDid: did,
});

function subscription(endpoint: string, key: string | null) {
	return {
		endpoint,
		options: {
			userVisibleOnly: true,
			applicationServerKey: key ? (urlBase64ToUint8Array(key).buffer as ArrayBuffer) : null,
		},
		toJSON: () => ({ endpoint, keys: { p256dh: `p256dh-${endpoint}`, auth: `auth-${endpoint}` } }),
		unsubscribe: vi.fn(async () => {
			if (current?.endpoint === endpoint) current = null;
			return true;
		}),
	};
}

let current: ReturnType<typeof subscription> | null;
let permission: NotificationPermission;
const pushManager = {
	getSubscription: vi.fn<() => Promise<typeof current>>(),
	subscribe: vi.fn<(options: { applicationServerKey: Uint8Array }) => Promise<typeof current>>(),
};
/** 渡された鍵で作った購読を返す。 */
async function subscribeWith(options: { applicationServerKey: Uint8Array }) {
	const key = btoa(String.fromCharCode(...options.applicationServerKey))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
	current = subscription('https://push.example/new', key);
	return current;
}

const storage = new Map<string, string>();

beforeEach(() => {
	vi.resetAllMocks();
	storage.clear();
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	current = null;
	permission = 'granted';
	pushManager.getSubscription.mockImplementation(async () => current);
	pushManager.subscribe.mockImplementation(subscribeWith);
	vi.stubGlobal('window', { PushManager: class {}, Notification: class {} });
	vi.stubGlobal('Notification', {
		get permission() {
			return permission;
		},
		requestPermission: vi.fn(async () => permission),
	});
	vi.stubGlobal('navigator', {
		onLine: true,
		serviceWorker: { ready: Promise.resolve({ pushManager }) },
	});
	store.listPushInstallations.mockResolvedValue([installation(ALICE), installation(BOB)]);
	store.loadPushInstallation.mockImplementation(async (did: string) => installation(did));
	store.savePushInstallation.mockResolvedValue(undefined);
	store.clearPushInstallation.mockResolvedValue(undefined);
	api.registerPushSubscription.mockResolvedValue(undefined);
	api.refreshPushSubscription.mockResolvedValue(undefined);
	api.deletePushInstallation.mockResolvedValue(undefined);
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('VAPID key mismatch (NOTIFY-17)', () => {
	it('replaces a subscription made with an old key and moves every account to it', async () => {
		const stale = subscription('https://push.example/old', OLD_KEY);
		current = stale;

		await refreshPushState({ force: true });

		expect(stale.unsubscribe).toHaveBeenCalledOnce();
		expect(pushManager.subscribe).toHaveBeenCalledOnce();
		expect(pushManager.subscribe.mock.calls[0][0].applicationServerKey).toEqual(
			urlBase64ToUint8Array(CURRENT_KEY),
		);
		// ほかのアカウントは capability で、今のアカウントは認証済みの登録で新しい購読へ移す。
		expect(api.refreshPushSubscription).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				installationId: `install-${BOB}`,
				endpoint: 'https://push.example/new',
			}),
		);
		expect(api.registerPushSubscription).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				installationId: `install-${ALICE}`,
				endpoint: 'https://push.example/new',
			}),
		);
		expect(pushState).toMatchObject({
			browserSubscribed: true,
			registration: 'registered',
			error: null,
		});
	});

	it('does not replace on a device whose intent is off', async () => {
		savePushIntent(ALICE, 'off');
		const stale = subscription('https://push.example/old', OLD_KEY);
		current = stale;

		await refreshPushState({ force: true });

		expect(stale.unsubscribe).not.toHaveBeenCalled();
		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(api.registerPushSubscription).not.toHaveBeenCalled();
		expect(loadPushIntent(ALICE)).toBe('off');
		expect(pushState).toMatchObject({ intentOn: false, error: 'key-repair-failed' });
	});

	it('treats an existing subscription without a recorded intent as on', async () => {
		current = subscription('https://push.example/old', OLD_KEY);

		await refreshPushState({ force: true });

		expect(pushManager.subscribe).toHaveBeenCalledOnce();
		expect(loadPushIntent(ALICE)).toBe('on');
	});

	it('brings back a subscription lost in a failed replacement on the next sync', async () => {
		current = subscription('https://push.example/old', OLD_KEY);
		pushManager.subscribe.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));
		await refreshPushState({ force: true });
		expect(current).toBeNull();
		expect(loadPushIntent(ALICE)).toBe('on');

		await refreshPushState({ force: true });

		expect(api.deletePushInstallation).toHaveBeenCalledWith(
			expect.objectContaining({ recipientDid: ALICE }),
			'subscription_lost',
		);
		expect(api.registerPushSubscription).toHaveBeenLastCalledWith(
			expect.objectContaining({ endpoint: 'https://push.example/new' }),
		);
		expect(pushState).toMatchObject({ browserSubscribed: true, error: null });
	});

	it('keeps a subscription made with the current key', async () => {
		const fresh = subscription('https://push.example/same', CURRENT_KEY);
		current = fresh;

		await refreshPushState({ force: true });

		expect(fresh.unsubscribe).not.toHaveBeenCalled();
		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(api.registerPushSubscription).toHaveBeenCalledWith(
			expect.objectContaining({ endpoint: 'https://push.example/same' }),
		);
	});

	it('does not replace when the browser cannot tell the key', async () => {
		const unknown = subscription('https://push.example/unknown', null);
		current = unknown;

		await refreshPushState({ force: true });

		expect(unknown.unsubscribe).not.toHaveBeenCalled();
		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(pushState.error).toBeNull();
	});

	it('does not subscribe on a device with notifications turned off', async () => {
		await refreshPushState({ force: true });

		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(pushState.browserSubscribed).toBe(false);
	});

	it('does not resubscribe without notification permission and reports the state', async () => {
		permission = 'default';
		const stale = subscription('https://push.example/old', OLD_KEY);
		current = stale;

		await refreshPushState({ force: true });

		expect(stale.unsubscribe).not.toHaveBeenCalled();
		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(api.registerPushSubscription).not.toHaveBeenCalled();
		expect(pushState).toMatchObject({
			browserSubscribed: true,
			registration: 'repair-needed',
			error: 'key-repair-failed',
		});
	});

	it('reports a failed resubscription without forgetting the accounts on this device', async () => {
		const stale = subscription('https://push.example/old', OLD_KEY);
		current = stale;
		pushManager.subscribe.mockRejectedValueOnce(new DOMException('aborted', 'AbortError'));

		await refreshPushState({ force: true });

		expect(stale.unsubscribe).toHaveBeenCalledOnce();
		expect(api.deletePushInstallation).not.toHaveBeenCalled();
		expect(store.clearPushInstallation).not.toHaveBeenCalled();
		expect(pushState).toMatchObject({ browserSubscribed: false, error: 'key-repair-failed' });
	});

	it('reports when the old subscription cannot be removed', async () => {
		const stale = subscription('https://push.example/old', OLD_KEY);
		stale.unsubscribe.mockResolvedValueOnce(false);
		current = stale;

		await refreshPushState({ force: true });

		expect(pushManager.subscribe).not.toHaveBeenCalled();
		expect(pushState).toMatchObject({ browserSubscribed: true, error: 'key-repair-failed' });
	});

	it('replaces an old-key subscription when notifications are turned on again', async () => {
		const stale = subscription('https://push.example/old', OLD_KEY);
		current = stale;

		await expect(enablePush()).resolves.toBe(true);

		expect(stale.unsubscribe).toHaveBeenCalledOnce();
		expect(api.registerPushSubscription).toHaveBeenCalledWith(
			expect.objectContaining({ endpoint: 'https://push.example/new' }),
		);
		expect(pushState).toMatchObject({ browserSubscribed: true, error: null });
	});

	it('leaves old-key subscriptions to the full refresh instead of the capability shortcut', async () => {
		current = subscription('https://push.example/old', OLD_KEY);

		await expect(refreshPushWithCapability()).resolves.toBe(false);
		expect(api.refreshPushSubscription).not.toHaveBeenCalled();
	});
});
