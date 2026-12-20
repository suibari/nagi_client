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
const oauth = vi.hoisted(() => ({ session: undefined as unknown }));

vi.mock('$env/static/public', () => ({ PUBLIC_VAPID_KEY: 'AQAB' }));
vi.mock('$lib/api/appview', () => ({ ...api, ApiRequestError: class extends Error {} }));
vi.mock('$lib/oauth/session.svelte', () => {
	oauth.session = writable<{ did: string } | null>(null);
	return { session: oauth.session };
});
vi.mock('$lib/i18n/i18n.svelte', () => ({ i18n: { locale: 'ja' } }));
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
	createPushInstallation: (recipientDid: string) => installation(recipientDid),
}));

import { session } from '$lib/oauth/session.svelte';
import { loadPushDisableRecord, savePushDisableRecord } from './push-disable-reason';
import { disablePush, enablePush, refreshPushState, unsubscribeAccount } from './push.svelte';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
let subscription: PushSubscription | null;
let permission: NotificationPermission;
let storage: Map<string, string>;

function fakeSubscription(): PushSubscription {
	return {
		endpoint: 'https://push.example/endpoint',
		toJSON: () => ({ keys: { p256dh: 'p256dh', auth: 'auth' } }),
		unsubscribe: vi.fn(async () => {
			subscription = null;
			return true;
		}),
	} as unknown as PushSubscription;
}

function installation(recipientDid: string): Installation {
	return { recipientDid, installationId: `id-${recipientDid}`, capability: 'capability' };
}

/** AppViewへ送った理由を、解除したアカウントごとに返す。 */
function sentReasons() {
	return [
		...api.deletePushInstallation.mock.calls.map(
			([input, reason]) => [(input as Installation).recipientDid, reason] as const,
		),
		...api.deletePushSubscription.mock.calls.map(([, reason]) => ['legacy', reason] as const),
	];
}

beforeEach(() => {
	vi.resetAllMocks();
	for (const call of Object.values(api)) call.mockResolvedValue({});
	store.installations = [];
	subscription = null;
	permission = 'granted';
	storage = new Map();
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
	vi.stubGlobal('localStorage', {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
	vi.stubGlobal('window', { PushManager: class {}, Notification: class {} });
	vi.stubGlobal('Notification', {
		get permission() {
			return permission;
		},
		requestPermission: async () => permission,
	});
	vi.stubGlobal('navigator', {
		onLine: true,
		serviceWorker: {
			ready: Promise.resolve({
				pushManager: {
					getSubscription: async () => subscription,
					subscribe: async () => (subscription = fakeSubscription()),
				},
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

describe('Push登録を解除する理由（NOTIFY-14）', () => {
	it('設定でオフにすると、全アカウントの解除に explicit_unsubscribe を送り、端末に残す', async () => {
		subscription = fakeSubscription();
		store.installations = [installation(ALICE), installation(BOB)];

		await disablePush();

		expect(sentReasons()).toEqual([
			[ALICE, 'explicit_unsubscribe'],
			[BOB, 'explicit_unsubscribe'],
		]);
		expect(loadPushDisableRecord()?.reason).toBe('explicit_unsubscribe');
	});

	it('installationを持たない旧クライアントの行にも理由を送る', async () => {
		subscription = fakeSubscription();

		await disablePush();

		expect(sentReasons()).toEqual([['legacy', 'explicit_unsubscribe']]);
	});

	it('起動時にブラウザの購読が消えていて許可が残っていれば subscription_lost を送る', async () => {
		store.installations = [installation(ALICE), installation(BOB)];

		await refreshPushState({ force: true });

		expect(sentReasons()).toEqual([
			[ALICE, 'subscription_lost'],
			[BOB, 'subscription_lost'],
		]);
		expect(loadPushDisableRecord()?.reason).toBe('subscription_lost');
	});

	it('通知の許可が取り消されていれば permission_revoked を送る', async () => {
		permission = 'denied';
		store.installations = [installation(ALICE)];

		await refreshPushState({ force: true });

		expect(sentReasons()).toEqual([[ALICE, 'permission_revoked']]);
		expect(loadPushDisableRecord()?.reason).toBe('permission_revoked');
	});

	it('登録が無い端末で購読が無くても、解除も記録もしない', async () => {
		await refreshPushState({ force: true });

		expect(sentReasons()).toEqual([]);
		expect(loadPushDisableRecord()).toBeNull();
	});

	it.each(['sign_out', 'data_deletion', 'account_removed'] as const)(
		'アカウント単位の解除（%s）はその理由を送り、端末の記録は変えない',
		async (reason) => {
			subscription = fakeSubscription();
			store.installations = [installation(ALICE), installation(BOB)];
			savePushDisableRecord('subscription_lost', 1);

			await unsubscribeAccount(BOB, reason);

			expect(sentReasons()).toEqual([[BOB, reason]]);
			expect(loadPushDisableRecord()).toEqual({ reason: 'subscription_lost', at: 1 });
		},
	);

	it('旧クライアントの登録を使用中のアカウントの認証で外すときも理由を送る', async () => {
		subscription = fakeSubscription();

		await unsubscribeAccount(ALICE, 'sign_out');

		expect(sentReasons()).toEqual([['legacy', 'sign_out']]);
	});

	it('AppViewへの登録が成功したら端末の記録を消す', async () => {
		savePushDisableRecord('explicit_unsubscribe');

		expect(await enablePush()).toBe(true);

		expect(loadPushDisableRecord()).toBeNull();
	});

	it('登録に失敗したら端末の記録を残す', async () => {
		savePushDisableRecord('subscription_lost', 1);
		api.registerPushSubscription.mockRejectedValue(new Error('boom'));

		expect(await enablePush()).toBe(false);

		expect(loadPushDisableRecord()).toEqual({ reason: 'subscription_lost', at: 1 });
	});

	it('壊れた記録や未知の理由は無いものとして読む', () => {
		storage.set('nagi.push.disable-reason', '{');
		expect(loadPushDisableRecord()).toBeNull();
		storage.set('nagi.push.disable-reason', JSON.stringify({ reason: 'sign_out', at: 1 }));
		expect(loadPushDisableRecord()).toBeNull();
	});

	it('端末の記録にアカウントを識別する情報を含めない', async () => {
		store.installations = [installation(ALICE)];

		await refreshPushState({ force: true });

		const raw = storage.get('nagi.push.disable-reason') ?? '';
		expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['at', 'reason']);
		expect(raw).not.toContain('did:');
	});
});
