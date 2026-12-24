import { expect, test, type Page } from '@playwright/test';

// issue #476（PROFILE-02・DIARY-03）: OAuthの復元が終わる前に設定ページを開いても、
// 保存済みの値を既定値で上書きしない。読み込みに失敗したら送らない。
const did = 'did:plc:settings-restore';

type RestoreWindow = Window & { releaseRestore?: () => void };
type Options = { stored: Record<string, unknown>; failLoad?: boolean };

async function setup(page: Page, path: string, options: Options) {
	const state = { failLoad: options.failLoad ?? false };
	const requests = { get: 0, put: [] as Record<string, unknown>[] };
	await page.route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.pathname.startsWith('/xrpc/')) {
			const method = url.pathname.split('/').pop();
			if (method === 'com.suibari.nagi.getPreferences') {
				requests.get += 1;
				if (state.failLoad) {
					return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
				}
				return route.fulfill({ json: options.stored });
			}
			if (method === 'com.suibari.nagi.putPreferences') {
				const body = route.request().postDataJSON();
				requests.put.push(body);
				return route.fulfill({ json: { ...options.stored, ...body } });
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
	await page.goto(path);
	await expect
		.poll(() => page.evaluate(() => typeof (window as RestoreWindow).releaseRestore), {
			timeout: 20_000,
		})
		.toBe('function');
	// 復元中は読み込み中だけを出し、ログインの案内も保存ボタンも出さず、読み込みもしない。
	// 「いまのbotたん」の欄も読み込み中を出すことがあるので、設定ページの中に絞る。
	await expect(
		page.locator('.settings-detail').getByRole('status', { name: '読み込み中…' }),
	).toBeVisible();
	await expect(page.getByRole('button', { name: '保存' })).toHaveCount(0);
	await expect(page.getByText('ログインしてください', { exact: false })).toHaveCount(0);
	expect(requests.get).toBe(0);
	return { requests, state };
}

const release = (page: Page) => page.evaluate(() => (window as RestoreWindow).releaseRestore?.());

test.describe('bot reply settings', () => {
	const stored = { replyFreq: 30, replyLength: 'long' };

	test('shows saved values after restore and sends only the changed item', async ({ page }) => {
		const { requests } = await setup(page, '/settings/bot-reply', { stored });
		await release(page);
		await expect(page.getByRole('slider', { name: '返信の確率' })).toHaveValue('30');
		await expect(page.getByRole('radio', { name: '長め' })).toBeChecked();
		await page.getByRole('radio', { name: '短め' }).check();
		await page.getByRole('button', { name: '保存' }).click();
		await expect.poll(() => requests.put.length).toBe(1);
		expect(requests.put[0]).toEqual({ replyLength: 'short' });
	});

	test('hides the form when loading fails and loads again on retry', async ({ page }) => {
		const { requests, state } = await setup(page, '/settings/bot-reply', {
			stored,
			failLoad: true,
		});
		await release(page);
		await expect(page.getByRole('alert')).toHaveText('リプライ設定を読み込めませんでした');
		await expect(page.getByRole('slider', { name: '返信の確率' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: '保存' })).toHaveCount(0);

		// 画面の他の部分も設定を読むので、件数は再試行の前後の差で見る。
		const before = requests.get;
		state.failLoad = false;
		await page.getByRole('button', { name: 'もう一度' }).click();
		await expect(page.getByRole('slider', { name: '返信の確率' })).toHaveValue('30');
		expect(requests.get).toBeGreaterThan(before);
		expect(requests.put).toHaveLength(0);
	});
});

test.describe('bot name settings', () => {
	const stored = { preferredName: 'なぎさん' };

	test('shows the saved name after restore and saves the new one', async ({ page }) => {
		const { requests } = await setup(page, '/settings/bot-name', { stored });
		await release(page);
		const input = page.getByRole('textbox', { name: '呼んでほしい名前' });
		await expect(input).toHaveValue('なぎさん');
		await expect(page.getByText('いまは「なぎさん」と呼ばれています。')).toBeVisible();
		await input.fill('なぎちゃん');
		await page.getByRole('button', { name: '保存' }).click();
		await expect.poll(() => requests.put.length).toBe(1);
		expect(requests.put[0]).toEqual({ preferredName: 'なぎちゃん' });
	});

	test('hides the form when loading fails and loads again on retry', async ({ page }) => {
		const { requests, state } = await setup(page, '/settings/bot-name', {
			stored,
			failLoad: true,
		});
		await release(page);
		await expect(page.getByRole('alert')).toHaveText('呼ばれ方を読み込めませんでした');
		await expect(page.getByRole('textbox', { name: '呼んでほしい名前' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: '保存' })).toHaveCount(0);

		// 画面の他の部分も設定を読むので、件数は再試行の前後の差で見る。
		const before = requests.get;
		state.failLoad = false;
		await page.getByRole('button', { name: 'もう一度' }).click();
		await expect(page.getByRole('textbox', { name: '呼んでほしい名前' })).toHaveValue('なぎさん');
		expect(requests.get).toBeGreaterThan(before);
		expect(requests.put).toHaveLength(0);
	});
});

test.describe('diary day settings', () => {
	const stored = {
		diaryDay: {
			manualTimezone: 'Asia/Tokyo',
			startHour: 21,
			current: { timezone: 'Asia/Tokyo', startHour: 21 },
		},
	};

	test('shows saved values after restore and saves the diary day', async ({ page }) => {
		const { requests } = await setup(page, '/settings/activity-analysis', { stored });
		await release(page);
		await expect(page.getByRole('combobox', { name: 'タイムゾーン' })).toHaveValue('Asia/Tokyo');
		const startHour = page.getByRole('combobox', { name: '1日の区切り' });
		await expect(startHour).toHaveValue('21');
		await startHour.selectOption('23');
		await page.getByRole('button', { name: '保存' }).click();
		await expect.poll(() => requests.put.length).toBe(1);
		expect(requests.put[0]).toEqual({ diaryDay: { timezone: 'Asia/Tokyo', startHour: 23 } });
	});

	test('hides the form when loading fails and loads again on retry', async ({ page }) => {
		const { requests, state } = await setup(page, '/settings/activity-analysis', {
			stored,
			failLoad: true,
		});
		await release(page);
		await expect(page.getByRole('alert')).toHaveText(
			'アクティビティ解析の設定を読み込めませんでした。',
		);
		await expect(page.getByRole('combobox', { name: '1日の区切り' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: '保存' })).toHaveCount(0);

		// 画面の他の部分も設定を読むので、件数は再試行の前後の差で見る。
		const before = requests.get;
		state.failLoad = false;
		await page.getByRole('button', { name: 'もう一度' }).click();
		await expect(page.getByRole('combobox', { name: '1日の区切り' })).toHaveValue('21');
		expect(requests.get).toBeGreaterThan(before);
		expect(requests.put).toHaveLength(0);
	});
});
