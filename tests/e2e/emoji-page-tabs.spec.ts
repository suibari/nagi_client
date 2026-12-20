import { expect, test, type Page } from '@playwright/test';

async function openSignedIn(page: Page, path: string, locale = 'ja') {
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: {
				generations: [],
				items: [],
				cards: [],
				folders: [],
				uris: [],
				drafts: [],
				records: [],
			},
		}),
	);
	await page.setViewportSize({ width: 1280, height: 700 });
	await page.goto(path);
	// 起動時のセッション復元が終わってから差し込む（途中で入れると復元で消える）。
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toBeVisible();
	await page.evaluate(async () => {
		// @ts-expect-error Vite resolves the browser module.
		const { session } = await import('/src/lib/oauth/session.svelte.ts');
		session.set({
			did: 'did:plc:emoji-tabs',
			getTokenInfo: async () => ({ scope: 'atproto' }),
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
		});
	}); // 未ログインでもタブは出る（ずかんのため）ので、ログイン後の表示に変わるのを待つ。
	// 未ログインでもタブは出る（ずかんのため）ので、ログイン後の中身が描かれるのを待つ。
	await expect(page.locator('.emoji-settings-tabs')).toBeVisible();
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toHaveCount(0);
}

/** 絵文字ページのタブだけ（ほかの部品のタブを含めない）。描かれるまで待つ。 */
async function tabNames(page: Page) {
	const tabs = page.locator('.emoji-settings-tabs').getByRole('tab');
	await expect(tabs.first()).toBeVisible();
	return (await tabs.allTextContents()).map((name) => name.trim());
}

test('タブは「えもじをつくる」「えもじずかん」「Myえもじ」で、つくる手段を見出しで区切る（EMOJI-10）', async ({
	page,
}) => {
	await openSignedIn(page, '/emoji');
	await expect(page.getByRole('tab', { name: 'えもじをつくる' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
	expect(await tabNames(page)).toEqual(['えもじをつくる', 'えもじずかん', 'Myえもじ']);
	const panel = page.getByRole('tabpanel');
	const headings = await panel.getByRole('heading', { level: 2 }).allTextContents();
	expect(headings.map((name) => name.trim())).toEqual(['えもじあっとでつくる', 'AIでつくる']);
	await expect(page.getByText('My絵文字')).toHaveCount(0);
	await expect(page.getByText(/PDS/)).toHaveCount(0);
});

test('?tab=generate は「えもじをつくる」を開いて AIでつくる へ移る', async ({ page }) => {
	await openSignedIn(page, '/emoji?tab=generate');
	await expect(page.getByRole('tab', { name: 'えもじをつくる' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
	await expect(page.getByRole('heading', { name: 'AIでつくる' })).toBeInViewport();
	await expect(
		page.locator('#emoji-generate textarea, #emoji-generate input').first(),
	).toBeVisible();
});

test('不正な・廃止したタブの値は既定のタブにする', async ({ page }) => {
	await openSignedIn(page, '/emoji?tab=single');
	await expect(page.getByRole('tab', { name: 'えもじをつくる' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
});

test('Myえもじを選ぶとURLに残し、えもじをつくるに戻すと外す', async ({ page }) => {
	await openSignedIn(page, '/emoji');
	await page.getByRole('tab', { name: 'Myえもじ' }).click();
	await expect(page).toHaveURL(/\?tab=mine$/);
	await page.getByRole('tab', { name: 'えもじをつくる' }).click();
	await expect(page).toHaveURL(/\/emoji$/);
});

test('英語表示のタブ名', async ({ page }) => {
	await openSignedIn(page, '/emoji', 'en');
	expect(await tabNames(page)).toEqual(['Make emoji', 'Emoji guide', 'My emoji']);
});
