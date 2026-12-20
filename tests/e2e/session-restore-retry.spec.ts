import { expect, test, type Page } from '@playwright/test';

// AUTH-02・AUTH-21: 起動時の復元が一時的な失敗で終わらないときは、未ログインと確定せずに確認を続ける。
const origin = 'https://nagi.suibari.com';
const DID = 'did:plc:restore';
const WAITING =
	'サーバーに接続できないため、ログイン状態を確認できていません。自動で確認を続けます。';

declare global {
	interface Window {
		restoreCalls?: number;
		serverBack?: boolean;
		sessionGone?: boolean;
	}
}

async function setup(page: Page) {
	await page.context().routeWebSocket('**/*', (socket) => socket.close());
	await page.context().route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== origin) return route.abort();
		if (url.pathname.startsWith('/xrpc/')) return route.fulfill({ json: {} });
		if (/\/@atproto_oauth-client-browser\.js$/.test(url.pathname)) {
			return route.fulfill({
				contentType: 'text/javascript',
				// 更新中に通信が落ちたときのライブラリの形をなぞる。保存したセッションが無くなると、
				// TokenRefreshError（sub を持ち、HTTP のステータスを持たない）で失敗する。
				body: `
					export class OAuthResponseError extends Error {}
					export class TokenRefreshError extends Error {}
					export class TokenRevokedError extends Error {}
					export class BrowserOAuthClient {
						async init() {
							throw new TypeError('Failed to fetch');
						}
						async restore(did, refresh) {
							window.restoreCalls = (window.restoreCalls ?? 0) + 1;
							if (refresh !== false) throw new Error('Unexpected refresh');
							if (window.sessionGone && window.restoreCalls > 1) {
								throw Object.assign(new TokenRefreshError('The session was deleted by another process'), { sub: did });
							}
							if (!window.serverBack) throw new TypeError('Failed to fetch');
							return { did, fetchHandler: (path, init) => fetch(new URL(path, location.origin), init) };
						}
					}
				`,
			});
		}
		const response = await route.fetch({
			url: new URL(url.pathname + url.search, 'http://127.0.0.1:4173').href,
		});
		await route.fulfill({ response });
	});
	await page.addInitScript((did) => {
		if (!localStorage.getItem('nagi-locale')) localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem('nagi.did', did);
	}, DID);
}

test('接続できない間は未ログインにせず、接続が戻るとログイン済みになる', async ({ page }) => {
	await setup(page);
	await page.goto(`${origin}/`);
	const notice = page.getByRole('status').filter({ hasText: WAITING });
	await expect(notice).toBeVisible();
	// 未ログイン向けのランディングもログインの入口も出さない。
	await expect(page.locator('.landing')).toBeHidden();
	await expect(page.getByRole('link', { name: 'ログイン / Nagiをはじめる' })).toHaveCount(0);

	await page.evaluate(() => (window.serverBack = true));
	await page.evaluate(() => window.dispatchEvent(new Event('online')));
	await expect(notice).toHaveCount(0);
	await expect(page.locator('.account-card')).toBeVisible();
	await expect(page).toHaveURL(`${origin}/`);
});

test('「もう一度確認する」ですぐにやり直す', async ({ page }) => {
	await setup(page);
	await page.goto(`${origin}/write`);
	await expect(page.getByText(WAITING)).toBeVisible();
	// 未ログインと確定していないので、ログイン画面へ移らない。
	await page.waitForTimeout(500);
	await expect(page).toHaveURL(`${origin}/write`);
	const calls = await page.evaluate(() => window.restoreCalls ?? 0);
	await page.evaluate(() => (window.serverBack = true));
	await page.getByRole('button', { name: 'もう一度確認する' }).click();
	await expect(page.getByText(WAITING)).toHaveCount(0);
	expect(await page.evaluate(() => window.restoreCalls)).toBeGreaterThan(calls);
	await expect(page).toHaveURL(`${origin}/write`);
});

test('セッションが無くなっていたと分かったときだけ、ログインボタンの下にエラーを出す', async ({
	page,
}) => {
	await setup(page);
	await page.goto(`${origin}/login`);
	await expect(page.getByText(WAITING)).toBeVisible();
	await expect(page.locator('.login-card').getByRole('alert')).toHaveCount(0);
	await page.evaluate(() => (window.sessionGone = true));
	await page.getByRole('button', { name: 'もう一度確認する' }).click();
	await expect(page.getByText(WAITING)).toHaveCount(0);
	await expect(page.locator('.login-card').getByRole('alert')).toHaveText(
		'ログイン状態を確認できませんでした。もう一度ログインしてから、お試しください。',
	);
});
