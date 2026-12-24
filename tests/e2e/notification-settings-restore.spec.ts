import { expect, test, type Page } from '@playwright/test';

// issue #460: OAuthの復元が終わる前に通知設定を開いても、保存済みの種別設定を既定値で上書きしない。
const did = 'did:plc:notification-settings-restore';
const saved = { reply: { list: false, push: false } };

type RestoreWindow = Window & { releaseRestore?: () => void };

async function setup(page: Page, { failLoad = false } = {}) {
	const requests = { get: 0, put: [] as unknown[] };
	await page.route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.pathname.startsWith('/xrpc/')) {
			const method = url.pathname.split('/').pop();
			if (method === 'com.suibari.nagi.getPreferences') {
				requests.get += 1;
				if (failLoad) return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
				return route.fulfill({ json: { notificationPreferences: saved } });
			}
			if (method === 'com.suibari.nagi.putPreferences') {
				const body = route.request().postDataJSON();
				requests.put.push(body.notificationPreferences);
				return route.fulfill({ json: { notificationPreferences: body.notificationPreferences } });
			}
			return route.fulfill({ json: {} });
		}
		if (/\/@atproto_oauth-client-browser\.js$/.test(url.pathname)) {
			// 起動時の復元（restore）を、テストが releaseRestore を呼ぶまで終わらせない。
			return route.fulfill({
				contentType: 'text/javascript',
				body: `
					export class OAuthResponseError extends Error {}
					export class TokenRefreshError extends Error {}
					export class TokenRevokedError extends Error {}
					export class FetchRequestError extends Error {}
					export class BrowserOAuthClient {
						async init() {}
						async restore(did) {
							await new Promise((resolve) => (window.releaseRestore = resolve));
							return {
								did,
								sub: did,
								fetchHandler: (path, init) => fetch(new URL(path, location.origin), init),
								getTokenInfo: async () => ({ scope: 'atproto' }),
							};
						}
					}
				`,
			});
		}
		return route.fallback();
	});
	await page.addInitScript((value) => {
		localStorage.setItem('nagi-locale', 'ja');
		// 直近のログインの目印を置き、起動時の復元を通す。
		localStorage.setItem('nagi.did', value);
	}, did);
	await page.goto('/settings/notifications');
	await expect
		.poll(() => page.evaluate(() => typeof (window as RestoreWindow).releaseRestore))
		.toBe('function');
	return requests;
}

const release = (page: Page) => page.evaluate(() => (window as RestoreWindow).releaseRestore?.());

test('waits for the session before loading, then keeps saved categories when toggling', async ({
	page,
}) => {
	const requests = await setup(page);
	// 復元中は読み込み中を出し、ログインの案内も種別のトグルも出さない。
	await expect(page.getByRole('status', { name: '読み込み中…' })).toBeVisible();
	await expect(page.getByRole('switch')).toHaveCount(0);
	await expect(page.getByText('ログインしてください', { exact: false })).toHaveCount(0);
	expect(requests.get).toBe(0);

	await release(page);
	const reply = page.getByRole('switch', { name: '返信', exact: true });
	await expect(reply).not.toBeChecked();
	const mention = page.getByRole('switch', { name: 'メンション', exact: true });
	await expect(mention).toBeChecked();
	await mention.click();
	await expect.poll(() => requests.put.length).toBe(1);
	expect(requests.put[0]).toEqual({
		reply: { list: false, push: false },
		mention: { list: false, push: false },
	});
});

test('does not save or show toggles when loading after restore fails', async ({ page }) => {
	const requests = await setup(page, { failLoad: true });
	await release(page);
	await expect(
		page.getByText('通知の設定を読み込めませんでした。', { exact: false }),
	).toBeVisible();
	await expect(page.getByRole('switch', { name: '返信', exact: true })).toHaveCount(0);
	expect(requests.put).toHaveLength(0);
});
