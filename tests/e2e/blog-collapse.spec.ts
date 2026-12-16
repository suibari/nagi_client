import { expect, test, type Page } from '@playwright/test';

// FEED-07: 折りたたんだブログの画像はカバーを含めて1枚まで。「続きを読む」は隠れているときだけ出す。
const svg =
	'<svg xmlns="http://www.w3.org/2000/svg" width="2000" height="1200"><rect width="2000" height="1200" fill="#8ab"/></svg>';

async function open(page: Page, width: number) {
	const requested = new Set<string>();
	await page.setViewportSize({ width, height: 900 });
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.route('**/api/blob/**', (route) => {
		requested.add(route.request().url().split('/').pop()!);
		return route.fulfill({ contentType: 'image/svg+xml', body: svg });
	});
	await page.goto('/dev/e2e/blog-collapse');
	await expect(page.getByTestId('inline13').locator('.post-text')).toBeVisible();
	return requested;
}

const inline = (page: Page, key: string) => page.getByTestId(key).locator('.post-inline-image');
const gallery = (page: Page, key: string) =>
	page.getByTestId(key).locator('.image-tile-wrap:not(.post-text *)');
const cover = (page: Page, key: string) => page.getByTestId(key).locator('.post-header-image');
const more = (page: Page, key: string) =>
	page.getByTestId(key).getByRole('button', { name: '続きを読む', exact: true });
const less = (page: Page, key: string) =>
	page.getByTestId(key).getByRole('button', { name: '閉じる', exact: true });

for (const width of [390, 1280]) {
	test.describe(`幅${width}px`, () => {
		test('画像だけの記事は1枚にたたみ、開閉で全画像を出し入れする', async ({ page }) => {
			const requested = await open(page, width);
			await expect(inline(page, 'inline13')).toHaveCount(1);
			await expect(inline(page, 'inline13')).toBeInViewport();
			const row = page.getByTestId('inline13').locator('.post-row');
			expect((await row.boundingBox())!.height).toBeLessThan(900);
			expect(requested.has('image13')).toBe(false);

			await more(page, 'inline13').click();
			await expect(inline(page, 'inline13')).toHaveCount(13);
			await less(page, 'inline13').click();
			await expect(inline(page, 'inline13')).toHaveCount(1);
			await expect(more(page, 'inline13')).toBeVisible();
		});

		test('隠した画像の空行を余白として残さない', async ({ page }) => {
			await open(page, width);
			await expect(inline(page, 'inline-spaced')).toHaveCount(1);
			await expect(page.getByTestId('inline-spaced').locator('.post-gap')).toHaveCount(1);
			await more(page, 'inline-spaced').click();
			await expect(inline(page, 'inline-spaced')).toHaveCount(5);
			await expect(page.getByTestId('inline-spaced').locator('.post-gap')).toHaveCount(5);
		});

		test('カバーがあれば本文の画像を出さない', async ({ page }) => {
			await open(page, width);
			await expect(cover(page, 'cover-inline')).toBeVisible();
			await expect(inline(page, 'cover-inline')).toHaveCount(0);
			await more(page, 'cover-inline').click();
			await expect(inline(page, 'cover-inline')).toHaveCount(3);
		});

		test('本文に置かれていない画像も開くまで隠す', async ({ page }) => {
			await open(page, width);
			await expect(cover(page, 'cover-loose')).toBeVisible();
			await expect(gallery(page, 'cover-loose')).toHaveCount(0);
			await more(page, 'cover-loose').click();
			await expect(gallery(page, 'cover-loose')).toHaveCount(4);
			await less(page, 'cover-loose').click();
			await expect(gallery(page, 'cover-loose')).toHaveCount(0);
		});

		test('続きを読むは隠れているときだけ出す', async ({ page }) => {
			await open(page, width);
			await expect(more(page, 'text-long')).toBeVisible();
			for (const key of ['cover-only', 'inline-one', 'text-short'])
				await expect(more(page, key), key).toHaveCount(0);
			await expect(inline(page, 'inline-one')).toBeVisible();

			await more(page, 'text-long').click();
			await expect(less(page, 'text-long')).toBeVisible();
			await less(page, 'text-long').click();
			await expect(more(page, 'text-long')).toBeVisible();
		});

		test('訳文でも1枚にたたむ', async ({ page }) => {
			await open(page, width);
			await expect(inline(page, 'translated')).toHaveCount(1);
			await more(page, 'translated').click();
			await expect(inline(page, 'translated')).toHaveCount(4);
		});

		test('通常投稿と3行日記の画像は減らさない', async ({ page }) => {
			await open(page, width);
			await expect(gallery(page, 'normal4')).toHaveCount(4);
			await expect(more(page, 'normal4')).toHaveCount(0);
			await expect(page.getByTestId('trilines').locator('.image-tile img')).toHaveCount(3);
		});
	});
}
