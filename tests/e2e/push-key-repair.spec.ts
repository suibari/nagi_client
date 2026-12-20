import { expect, test, type Page } from '@playwright/test';

/**
 * 端末の購読を差し替え、作ったときのVAPID公開鍵が今の鍵と違う状態を再現する（NOTIFY-17）。
 * failSubscribes 回だけ購読の作り直しを失敗させる。
 */
async function open(page: Page, failSubscribes: number) {
	const registered: string[] = [];
	await page.addInitScript((failures) => {
		localStorage.setItem('nagi-locale', 'ja');
		let remainingFailures = failures;
		const make = (endpoint: string, key: ArrayBuffer) => ({
			endpoint,
			options: { userVisibleOnly: true, applicationServerKey: key },
			toJSON: () => ({ endpoint, keys: { p256dh: 'p256dh', auth: 'auth' } }),
			unsubscribe: async () => {
				current = null;
				return true;
			},
		});
		let current: ReturnType<typeof make> | null = make(
			'https://push.example/old',
			new Uint8Array([4, 9, 8, 10, 11]).buffer,
		);
		const pushManager = {
			getSubscription: async () => current,
			subscribe: async (options: { applicationServerKey: Uint8Array }) => {
				if (remainingFailures-- > 0) throw new DOMException('aborted', 'AbortError');
				current = make('https://push.example/new', options.applicationServerKey.slice().buffer);
				return current;
			},
		};
		Object.defineProperty(navigator.serviceWorker, 'ready', {
			get: () => Promise.resolve({ pushManager }),
		});
		Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
		Notification.requestPermission = async () => 'granted';
	}, failSubscribes);
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		if (method === 'com.suibari.nagi.registerPushSubscription') {
			registered.push(route.request().postDataJSON().endpoint);
			return route.fulfill({ json: { registered: true } });
		}
		if (method === 'com.suibari.nagi.getPreferences')
			return route.fulfill({ json: { notificationPreferences: {} } });
		return route.fulfill({ json: {} });
	});
	await page.goto('/dev/e2e/notification-settings');
	await expect(page.getByText('通知する内容')).toBeVisible({ timeout: 20_000 });
	// PUBLIC_VAPID_KEY の無い開発サーバーではPushが非対応の表示になり、照合まで進まない。
	test.skip(
		await page.getByText('この端末・ブラウザはプッシュ通知に対応していません。').isVisible(),
		'PUBLIC_VAPID_KEY を設定した開発サーバーで実行する',
	);
	return registered;
}

const toggle = (page: Page) => page.getByRole('switch', { name: 'この端末で通知を受け取る' });
const repairFailed = '通知の受け取り設定を新しくできなかったため、通知が届きません。';

test('replaces a subscription made with an old VAPID key when the settings open', async ({
	page,
}) => {
	const registered = await open(page, 0);
	await expect.poll(() => registered).toContain('https://push.example/new');
	expect(registered).not.toContain('https://push.example/old');
	await expect(toggle(page)).toBeChecked();
	await expect(page.getByText(repairFailed)).toHaveCount(0);
});

test('shows a failed replacement in the settings and retries it', async ({ page }) => {
	const registered = await open(page, 1);
	await expect(page.getByRole('alert')).toContainText(repairFailed);
	await expect(toggle(page)).not.toBeChecked();
	expect(registered).toEqual([]);

	await page.getByRole('button', { name: 'もう一度試す' }).click();
	await expect.poll(() => registered).toEqual(['https://push.example/new']);
	await expect(toggle(page)).toBeChecked();
	await expect(page.getByText(repairFailed)).toHaveCount(0);
});
