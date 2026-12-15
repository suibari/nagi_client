import { expect, test, type Page } from '@playwright/test';

const body =
	'あっとTRPGで冒険しました！\n結果は「大成功」でした 🌱 & 100%\nhttps://example.com/r?a=1&b=2';
const intent = `/compose?text=${encodeURIComponent(body)}`;

async function start(page: Page, options: { signedIn: boolean; locale?: 'ja' | 'en' }) {
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], drafts: [], uris: [], feeds: [], folders: [], count: 0 } }),
	);
	await page.addInitScript((locale) => {
		localStorage.setItem('nagi-locale', locale);
		localStorage.setItem('nagi-last-post-scope', 'feed');
	}, options.locale ?? 'ja');
	if (!options.signedIn) return;
	// 直接開いたときの動きを見るため、セッションの復元だけを差し替える。
	await page.route('**/src/lib/oauth/session.svelte.ts*', async (route) => {
		const response = await route.fetch();
		const source = await response.text();
		const marker = 'export async function initOAuth() {';
		if (!source.includes(marker)) throw new Error('initOAuth not found');
		await route.fulfill({
			response,
			body: source.replace(
				marker,
				`${marker}
				session.set({
					did: 'did:plc:compose-intent-test',
					fetchHandler: (url, init) => fetch(url, init),
					getTokenInfo: async () => ({ scope: '' }),
				});
				oauthReady.set(true);
				return;`,
			),
		});
	});
}

const editorLines = (page: Page) =>
	page.locator('.post-modal .composer-write [contenteditable="true"] .cm-line');

async function expectComposer(page: Page) {
	await expect(page.locator('.post-modal')).toBeVisible();
	await expect(editorLines(page)).toHaveText(body.split('\n'));
	await expect(page).toHaveURL(/\/$/);
}

for (const [name, viewport] of [
	['pc', { width: 1280, height: 800 }],
	['mobile', { width: 375, height: 812 }],
] as const)
	test(`ログイン済みなら文面入りの投稿画面を開く（${name}）`, async ({ page }) => {
		const writes: string[] = [];
		page.on('request', (request) => {
			if (/com\.atproto\.repo\.createRecord/.test(request.url()))
				writes.push(request.postData() ?? '');
		});
		await start(page, { signedIn: true });
		await page.setViewportSize(viewport);
		await page.goto(intent);
		await expectComposer(page);
		expect(writes.filter((data) => data.includes('com.suibari.nagi.post'))).toEqual([]);
		expect(
			await page.locator('.post-modal').evaluate((el) => el.scrollWidth <= el.clientWidth),
		).toBe(true);
	});

test('urlを分けて渡すと文面の次の行に入る', async ({ page }) => {
	await start(page, { signedIn: true });
	await page.goto('/compose?text=hello&url=https%3A%2F%2Fexample.com%2Fa');
	await expect(editorLines(page)).toHaveText(['hello', 'https://example.com/a']);
});

test('開いた後に再読み込みしても文面を重ねない', async ({ page }) => {
	await start(page, { signedIn: true });
	await page.goto(intent);
	await expectComposer(page);
	page.on('dialog', (dialog) => void dialog.accept());
	await page.reload();
	await expect(page.getByRole('button', { name: '投稿する', exact: true })).toBeVisible();
	await expect(page.locator('.post-modal')).toBeHidden();
});

for (const [locale, reason] of [
	['ja', 'ログインすると、シェアの文面が入った投稿画面が開きます'],
	['en', 'Log in and your text will be ready to post.'],
] as const)
	test(`未ログインならログイン後に同じ文面で開く（${locale}）`, async ({ page }) => {
		await start(page, { signedIn: false, locale });
		await page.goto(intent);
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByText(reason, { exact: true })).toBeVisible();
		// 認可から戻ったところを再現する。
		await page.evaluate(async () => {
			const path = '/src/lib/oauth/session.svelte.ts';
			const auth = await import(/* @vite-ignore */ path);
			auth.session.set({
				did: 'did:plc:compose-intent-test',
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: '' }),
			});
			const link = document.createElement('a');
			link.href = '/oauth/callback';
			document.body.append(link);
			link.click();
			link.remove();
		});
		await expectComposer(page);
		expect(await page.evaluate(() => localStorage.getItem('nagi.oauth.return-to'))).toBeNull();
	});
