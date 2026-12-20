import { expect, test, type Page } from '@playwright/test';

const DID = 'did:plc:notification-settings-viewer';

type Setup = { intent?: 'on' | 'off'; permission: NotificationPermission; locale?: 'ja' | 'en' };

/** ブラウザの通知の許可とPushの購読を差し替え、設定画面を開く（NOTIFY-15・NOTIFY-16）。 */
async function open(page: Page, setup: Setup) {
	const registered: unknown[] = [];
	await page.addInitScript(
		({ did, intent, permission, locale }) => {
			localStorage.setItem('nagi-locale', locale);
			if (intent) localStorage.setItem('nagi.push-intent.v1', JSON.stringify({ [did]: intent }));
			const calls = { subscribe: 0, requestPermission: 0 };
			(window as unknown as { __push: typeof calls }).__push = calls;
			let subscription: unknown = null;
			const pushManager = {
				getSubscription: async () => subscription,
				subscribe: async () => {
					calls.subscribe++;
					subscription = {
						endpoint: 'https://push.example/e2e',
						toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
						unsubscribe: async () => ((subscription = null), true),
					};
					return subscription;
				},
			};
			Object.defineProperty(window, 'Notification', {
				configurable: true,
				value: {
					permission,
					requestPermission: async () => {
						calls.requestPermission++;
						return permission;
					},
				},
			});
			Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} });
			Object.defineProperty(navigator, 'serviceWorker', {
				configurable: true,
				value: {
					ready: Promise.resolve({ pushManager }),
					register: async () => ({}),
					addEventListener: () => undefined,
					removeEventListener: () => undefined,
					getRegistration: async () => undefined,
					controller: null,
				},
			});
		},
		{ did: DID, intent: setup.intent, permission: setup.permission, locale: setup.locale ?? 'ja' },
	);
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		if (method === 'com.suibari.nagi.getPreferences')
			return route.fulfill({ json: { notificationPreferences: {} } });
		if (method === 'com.suibari.nagi.registerPushSubscription')
			registered.push(route.request().postDataJSON());
		return route.fulfill({ json: {} });
	});
	await page.goto('/dev/e2e/notification-settings');
	await expect(
		page.getByText(setup.locale === 'en' ? 'What to notify' : '通知する内容'),
	).toBeVisible({ timeout: 20_000 });
	// この確認ページは起動時の同期を経ないので、画面の復帰と同じ同期（+layout）を走らせる。
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	test.skip(
		await page.getByText('プッシュ通知に対応していません').isVisible(),
		'PUBLIC_VAPID_KEY が空の開発サーバーでは Push が非対応になる',
	);
	const calls = () =>
		page.evaluate(
			() =>
				(window as unknown as { __push: { subscribe: number; requestPermission: number } }).__push,
		);
	return { registered, calls };
}

const pushSwitch = (page: Page) => page.getByRole('switch', { name: 'この端末で通知を受け取る' });

test('resubscribes an account that had turned push on, without a permission prompt', async ({
	page,
}) => {
	const { registered, calls } = await open(page, { intent: 'on', permission: 'granted' });
	await expect(pushSwitch(page)).toBeChecked();
	expect(await calls()).toEqual({ subscribe: 1, requestPermission: 0 });
	expect(registered).toEqual([expect.objectContaining({ endpoint: 'https://push.example/e2e' })]);
});

test('does not resubscribe after push was explicitly turned off', async ({ page }) => {
	const { registered, calls } = await open(page, { intent: 'off', permission: 'granted' });
	await expect(pushSwitch(page)).not.toBeChecked();
	expect(await calls()).toEqual({ subscribe: 0, requestPermission: 0 });
	expect(registered).toEqual([]);
});

test('explains that the browser blocks notifications the user had turned on', async ({ page }) => {
	const { calls } = await open(page, { intent: 'on', permission: 'denied' });
	await expect(
		page.getByText(
			'以前この端末で通知をオンにしていましたが、ブラウザ側で通知がブロックされている',
		),
	).toBeVisible();
	await expect(pushSwitch(page)).toHaveCount(0);
	expect(await calls()).toEqual({ subscribe: 0, requestPermission: 0 });
});

test('explains a removed permission and keeps the switch to ask again', async ({ page }) => {
	const { calls } = await open(page, { intent: 'on', permission: 'default' });
	await expect(
		page.getByText('もう一度オンにすると、許可を確認する画面が開きます。'),
	).toBeVisible();
	await expect(pushSwitch(page)).not.toBeChecked();
	expect(await calls()).toEqual({ subscribe: 0, requestPermission: 0 });
});

test('keeps the usual blocked message for accounts that never turned push on', async ({ page }) => {
	await open(page, { permission: 'denied' });
	await expect(page.getByText('通知がブラウザ側でブロックされています。')).toBeVisible();
	await expect(page.getByText('以前この端末で通知をオンにしていました')).toHaveCount(0);
});
