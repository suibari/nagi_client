import { expect, test, type Page } from '@playwright/test';

// AUTH-20・AUTH-21・UI-24・UI-25: サーバー障害時のログイン画面の失敗表示。
const origin = 'https://nagi.suibari.com';
const UNAVAILABLE =
	'ログインを始められませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。';

type Failure = 'unreachable' | 'unavailable' | 'rejected' | 'hang' | 'restore';

async function setup(page: Page, failure: Failure, locale: 'ja' | 'en' = 'ja') {
	await page.context().routeWebSocket('**/*', (socket) => socket.close());
	await page.context().route('**/*', async (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== origin) return route.abort();
		if (url.pathname.startsWith('/xrpc/')) return route.fulfill({ json: {} });
		if (/\/@atproto_oauth-client-browser\.js$/.test(url.pathname)) {
			return route.fulfill({
				contentType: 'text/javascript',
				// ライブラリの形（OAuthResolverError の cause、FetchResponseError の statusCode）をなぞる。
				body: `
					export class OAuthResponseError extends Error {}
					export class TokenRefreshError extends Error {}
					export class TokenRevokedError extends Error {}
					export class FetchRequestError extends Error {}
					const failure = ${JSON.stringify(failure)};
					export class BrowserOAuthClient {
						async init() {
							if (failure === 'restore') throw new TypeError('Failed to fetch');
						}
						async signIn(input, options) {
							window.signInSignals = (window.signInSignals ?? 0) + (options.signal ? 1 : 0);
							if (failure === 'hang') return new Promise(() => {});
							if (failure === 'unreachable') {
								throw new Error('Failed to resolve OAuth server metadata', {
									cause: new TypeError('Failed to fetch'),
								});
							}
							if (failure === 'unavailable') {
								throw new Error('Failed to resolve OAuth server metadata', {
									cause: Object.assign(new Error('Service Unavailable'), { statusCode: 503 }),
								});
							}
							throw new Error('Failed to resolve identity', {
								cause: Object.assign(new Error('Not Found'), { statusCode: 404 }),
							});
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
	await page.addInitScript((value) => {
		if (!localStorage.getItem('nagi-locale')) localStorage.setItem('nagi-locale', value);
		// 起動時の復元を通すため、直近のログインの目印を置く。
		if (location.pathname === '/login') localStorage.setItem('nagi.did', 'did:plc:restore');
	}, locale);
}

async function tryLogin(page: Page) {
	await page.goto(`${origin}/login`);
	const card = page.locator('.login-card');
	const handle = card.getByRole('textbox');
	await handle.fill('alice.bsky.social');
	// 候補の一覧がボタンに重なるので、入力欄の Enter で送る（ボタンと同じ処理）。
	await handle.press('Enter');
	return card;
}

for (const failure of ['unreachable', 'unavailable'] as const) {
	test(`${failure}: ログインボタンの直下に赤系で出し、ハンドルと連携の選択を残す`, async ({
		page,
	}) => {
		await setup(page, failure);
		await page.goto(`${origin}/login`);
		const card = page.locator('.login-card');
		const handle = card.getByRole('textbox');
		const optIn = card.getByRole('switch', { name: 'Blueskyと連携する' });
		await optIn.click();
		await handle.fill('alice.bsky.social');
		const login = card.getByRole('button', { name: 'ログイン', exact: true });
		await handle.press('Enter');

		const alert = card.getByRole('alert');
		await expect(alert).toHaveText(UNAVAILABLE);
		await expect(alert).not.toContainText(/通信状態|PDS|Failed to fetch|503/);
		await expect(login).toBeEnabled();
		await expect(handle).toHaveValue('alice.bsky.social');
		await expect(optIn).toBeChecked();

		// ボタンのすぐ下（次の兄弟要素）で、新規登録の節より上にある。
		expect(await alert.evaluate((node) => node.previousElementSibling?.textContent?.trim())).toBe(
			'ログイン',
		);
		const [alertBox, signupBox] = await Promise.all([
			alert.boundingBox(),
			card.locator('.signup-path').boundingBox(),
		]);
		expect(alertBox!.y).toBeLessThan(signupBox!.y);

		// 赤系（状態の色 --danger）で表示する。
		const [color, danger] = await alert.evaluate((node) => {
			const probe = document.createElement('span');
			probe.style.color = 'var(--danger)';
			document.body.append(probe);
			const expected = getComputedStyle(probe).color;
			probe.remove();
			return [getComputedStyle(node).color, expected];
		});
		expect(color).toBe(danger);
	});
}

test('サーバーには届いたが始められないときは、ハンドルの確認を促す', async ({ page }) => {
	await setup(page, 'rejected');
	const card = await tryLogin(page);
	await expect(card.getByRole('alert')).toHaveText(
		'ログインを始められませんでした。ハンドルを確認して、もう一度お試しください。',
	);
});

for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 375, height: 667 },
]) {
	test(`スマホ幅 ${viewport.width}×${viewport.height} でも、スクロールせずにエラーが見える`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		await setup(page, 'unavailable');
		const card = await tryLogin(page);
		const alert = card.getByRole('alert');
		await expect(alert).toHaveText(UNAVAILABLE);
		await expect(alert).toBeInViewport({ ratio: 1 });
		await expect(card.getByRole('button', { name: 'ログイン', exact: true })).toBeInViewport();
		expect(await page.evaluate(() => scrollY)).toBe(0);
	});
}

test('応答が返らないまま20秒たつと打ち切り、同じ表示にする', async ({ page }) => {
	await page.clock.install();
	await setup(page, 'hang');
	const card = await tryLogin(page);
	const login = card.getByRole('button', { name: '移動しています…', exact: true });
	await expect(login).toBeDisabled();
	await page.clock.runFor(19_000);
	await expect(card.getByRole('alert')).toHaveCount(0);
	await page.clock.runFor(1_500);
	await expect(card.getByRole('alert')).toHaveText(UNAVAILABLE);
	await expect(card.getByRole('button', { name: 'ログイン', exact: true })).toBeEnabled();
	expect(
		await page.evaluate(() => (window as Window & { signInSignals?: number }).signInSignals),
	).toBe(1);
});

test('新規登録の失敗は登録先のボタンの下に赤系で出す', async ({ page }) => {
	await setup(page, 'unreachable');
	await page.goto(`${origin}/login`);
	const card = page.locator('.login-card');
	await card.getByRole('button', { name: 'アカウント作成', exact: true }).click();
	await card.getByRole('button', { name: 'Bluesky', exact: true }).click();
	const alert = card.locator('.signup-path').getByRole('alert');
	await expect(alert).toHaveText(
		'登録を始められませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
	);
	await expect(card.getByRole('button', { name: 'Bluesky', exact: true })).toBeEnabled();
});

test('英語表示でも同じ分類の文言を出す', async ({ page }) => {
	await setup(page, 'unavailable', 'en');
	const card = await tryLogin(page);
	await expect(card.getByRole('alert')).toHaveText(
		'Could not start login. The server could not be reached. Please wait a while and try again.',
	);
});

test('起動時のセッション復元の失敗は、生の英語ではなく分類した文言をボタンの下に出す', async ({
	page,
}) => {
	await setup(page, 'restore');
	await page.goto(`${origin}/login`);
	const alert = page.locator('.login-card').getByRole('alert');
	await expect(alert).toHaveText(
		'ログイン状態を確認できませんでした。サーバーに接続できないため、時間をおいて、もう一度お試しください。',
	);
	await expect(page.getByText('Failed to fetch')).toHaveCount(0);
});
