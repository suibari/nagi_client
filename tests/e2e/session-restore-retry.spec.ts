import { expect, test, type Page } from '@playwright/test';
import { expectNoStatusLink, expectStatusLink } from './fixtures/service-status';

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
		failedHost?: string;
		hangInit?: boolean;
		hangRestore?: boolean;
		finishInit?: () => void;
		failInit?: () => void;
		initOk?: boolean;
	}
}

type Hang = { init?: boolean; restore?: boolean; initOk?: boolean };

async function setup(
	page: Page,
	baseURL: string | undefined,
	failedHost?: string,
	hang: Hang = {},
) {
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
					export class FetchRequestError extends Error {}
					export const isExpectedSessionError = (error) =>
						error instanceof TokenRefreshError || error instanceof TokenRevokedError;
					export class BrowserOAuthClient {
						sessionGetter = { getSession: async () => undefined, delStored: async () => undefined };
						async init() {
							// 復元が返らない（更新の通信や Web Lock の待ちが終わらない）ときの形。
							const did = localStorage.getItem('nagi.did');
							const session = { did, fetchHandler: (path, init) => fetch(new URL(path, location.origin), init) };
							if (window.initOk) return { session };
							if (window.hangInit) {
								return new Promise((resolve, reject) => {
									window.finishInit = () => resolve({ session });
									window.failInit = () => reject(new TypeError('Failed to fetch'));
								});
							}
							throw new TypeError('Failed to fetch');
						}
						async restore(did, refresh) {
							window.restoreCalls = (window.restoreCalls ?? 0) + 1;
							if (window.hangRestore) return new Promise(() => {});
							if (refresh !== false) throw new Error('Unexpected refresh');
							if (window.sessionGone && window.restoreCalls > 1) {
								throw Object.assign(new TokenRefreshError('The session was deleted by another process'), { sub: did });
							}
							if (!window.serverBack) {
								// 認可サーバーの情報の取得に失敗したときの FetchRequestError の形。
								const request = window.failedHost
									? { url: 'https://' + window.failedHost + '/.well-known/oauth-authorization-server' }
									: undefined;
								throw Object.assign(new TypeError('Failed to fetch'), { request });
							}
							return { did, fetchHandler: (path, init) => fetch(new URL(path, location.origin), init) };
						}
					}
				`,
			});
		}
		const response = await route.fetch({
			url: new URL(url.pathname + url.search, baseURL ?? 'http://127.0.0.1:4173').href,
		});
		await route.fulfill({ response });
	});
	await page.addInitScript(
		({ did, failedHost, hang }) => {
			if (!localStorage.getItem('nagi-locale')) localStorage.setItem('nagi-locale', 'ja');
			localStorage.setItem('nagi.did', did);
			if (failedHost) window.failedHost = failedHost;
			if (hang.init) window.hangInit = true;
			if (hang.restore) window.hangRestore = true;
			if (hang.initOk) window.initOk = true;
		},
		{ did: DID, failedHost, hang },
	);
}

// 読み込み中の通信の途中でテストが終わると、route.fetch がテストの外のエラーになる。
test.afterEach(async ({ page }) => {
	await page.context().unrouteAll({ behavior: 'ignoreErrors' });
});

test('接続できない間は未ログインにせず、接続が戻るとログイン済みになる', async ({
	page,
	baseURL,
}) => {
	await setup(page, baseURL);
	await page.goto(`${origin}/`);
	const notice = page.getByText(WAITING);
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

test('「もう一度確認する」ですぐにやり直す', async ({ page, baseURL }) => {
	await setup(page, baseURL);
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
	baseURL,
}) => {
	await setup(page, baseURL);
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

test('接続できないサーバーを名指しする', async ({ page, baseURL }) => {
	await setup(page, baseURL, 'pds.nagi.nexus');
	await page.goto(`${origin}/`);
	await expect(
		page.getByText(
			'Nagiのサーバーに接続できないため、ログイン状態を確認できていません。復旧までしばらくお待ちください。自動で確認を続けます。',
		),
	).toBeVisible();
	const region = page.locator('.session-restore-region');
	await expectStatusLink(region);
	for (const width of [320, 375, 600]) {
		await page.setViewportSize({ width, height: 700 });
		await expect(region.getByRole('link')).toBeInViewport({ ratio: 1 });
		await expect(region.getByRole('button', { name: 'もう一度確認する' })).toBeInViewport({
			ratio: 1,
		});
	}
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.evaluate(() => (window.failedHost = 'bsky.social'));
	await page.getByRole('button', { name: 'もう一度確認する' }).click();
	await expect(
		page.getByText(
			'Blueskyのサーバー（bsky.social）に接続できないため、ログイン状態を確認できていません。復旧までしばらくお待ちください。自動で確認を続けます。',
		),
	).toBeVisible();
	await expectNoStatusLink(region);
	await page.evaluate(() => (window.failedHost = 'pds.example.com'));
	await page.getByRole('button', { name: 'もう一度確認する' }).click();
	await expect(
		page.getByText(
			'ご利用のサーバー（pds.example.com）に接続できないため、ログイン状態を確認できていません。復旧までしばらくお待ちください。自動で確認を続けます。',
		),
	).toBeVisible();
	await expectNoStatusLink(region);
	await page.evaluate(() => (window.serverBack = true));
	await page.getByRole('button', { name: 'もう一度確認する' }).click();
	await expect(page.locator('.account-card')).toBeVisible();
});

test('英語でも接続できないサーバーを名指しする', async ({ page, baseURL }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
	await setup(page, baseURL, 'pds.example.com');
	await page.goto(`${origin}/`);
	await expect(
		page.getByText(
			'Could not reach your server (pds.example.com) to check your login status. Please wait a while for it to recover. We will keep trying automatically.',
		),
	).toBeVisible();
});

// issue #514: 起動時の復元が返らないときも、未ログインにせず、案内とやり直しのボタンを出す。
const SLOW =
	'ログイン状態の確認に時間がかかっているため、まだ確認できていません。自動で確認を続けます。しばらくたっても変わらないときは、タブを閉じて開き直してください。';

test.describe('復元が返らないとき', () => {
	test('10秒で案内とボタンを出し、遅れて返った復元でログイン済みになる', async ({
		page,
		baseURL,
	}) => {
		await page.clock.install();
		await setup(page, baseURL, undefined, { init: true, restore: true });
		await page.goto(`${origin}/write`);
		await expect.poll(() => page.evaluate(() => Boolean(window.finishInit))).toBe(true);
		await page.clock.runFor(3_000);
		await expect(page.getByText('ログイン状態を確認しています…')).toBeVisible();
		await expect(page.getByText(SLOW)).toHaveCount(0);
		await page.clock.runFor(7_000);
		await expect(page.getByText(SLOW)).toBeVisible();
		await expect(page.getByRole('button', { name: 'もう一度確認する' })).toBeVisible();
		await expect(page).toHaveURL(`${origin}/write`);
		await expect(page.locator('.landing')).toBeHidden();
		// 起動時の復元を待っている間は、別の復元を重ねない。
		await page.getByRole('button', { name: 'もう一度確認する' }).click();
		await page.clock.runFor(60_000);
		expect(await page.evaluate(() => window.restoreCalls ?? 0)).toBe(0);
		await expect(page.getByText(SLOW)).toBeVisible();

		await page.evaluate(() => window.finishInit?.());
		await expect(page.getByText(SLOW)).toHaveCount(0);
		await expect(page.locator('.session-restore-notice')).toHaveCount(0);
		await expect(page).toHaveURL(`${origin}/write`);
	});

	test('起動時の復元が遅れて失敗したあと、「もう一度確認する」で復元できる', async ({
		page,
		baseURL,
	}) => {
		await page.clock.install();
		await setup(page, baseURL, undefined, { init: true });
		await page.goto(`${origin}/`);
		// 復元が始まったのを確かめてから、上限まで進める。
		await expect.poll(() => page.evaluate(() => Boolean(window.failInit))).toBe(true);
		await page.clock.runFor(10_000);
		await expect(page.getByText(SLOW)).toBeVisible();
		await page.evaluate(() => window.failInit?.());
		await page.evaluate(() => (window.serverBack = true));
		await page.getByRole('button', { name: 'もう一度確認する' }).click();
		await expect(page.getByText(SLOW)).toHaveCount(0);
		await expect(page.locator('.account-card')).toBeVisible();
		expect(await page.evaluate(() => window.restoreCalls)).toBe(1);
	});

	test('英語でも、タブの開き直しを添えた案内を出す', async ({ page, baseURL }) => {
		await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
		await page.clock.install();
		await setup(page, baseURL, undefined, { init: true, restore: true });
		await page.goto(`${origin}/`);
		await expect.poll(() => page.evaluate(() => Boolean(window.finishInit))).toBe(true);
		await page.clock.runFor(10_000);
		await expect(
			page.getByText(
				'Checking your login status is taking longer than usual, so it has not been confirmed yet. We will keep checking automatically. If nothing changes after a while, please close this tab and open it again.',
			),
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
	});

	test('すぐに復元できたときは案内を出さない', async ({ page, baseURL }) => {
		await page.clock.install();
		await setup(page, baseURL, undefined, { initOk: true });
		await page.goto(`${origin}/`);
		await expect(page.locator('.account-card')).toBeVisible();
		await page.clock.runFor(30_000);
		await expect(page.locator('.session-restore-notice')).toHaveCount(0);
		expect(await page.evaluate(() => window.restoreCalls ?? 0)).toBe(0);
	});
});
