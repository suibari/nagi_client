import { expect, test } from '@playwright/test';

// ふりかえりの総評（SEASON-05）。日記と同じノートの紙に、総評があるときだけ botたんの署名を書く。
test.use({ locale: 'ja-JP' });

const review = (page: import('@playwright/test').Page) =>
	page.locator('section', { has: page.getByRole('heading', { name: 'botたんの総評' }) });

test('総評があれば、紙の末尾に botたんの署名を書く', async ({ page }) => {
	await page.goto('/dev/wrapped');
	const section = review(page);
	await expect(section.getByText(/2026年も本当におつかれさま/)).toBeVisible();
	const signature = section.locator('.notebook-signature');
	await expect(signature).toHaveText('全肯定botたん');
	await expect(section.locator(':scope > :last-child')).toHaveClass(/notebook-signature/);
});

test('botたんの情報が無いときは日記と同じ既定の名前で署名する', async ({ page }) => {
	await page.goto('/dev/wrapped?buzz=none');
	await expect(review(page).locator('.notebook-signature')).toHaveText('Botたん');
});

test('シェアした画面の総評にも署名を書く', async ({ page }) => {
	await page.goto('/dev/wrapped?view=shared');
	await expect(review(page).locator('.notebook-signature')).toHaveText('全肯定botたん');
});

test('総評が無ければ署名を出さない', async ({ page }) => {
	await page.goto('/dev/wrapped?review=none');
	const section = review(page);
	await expect(section.getByText('総評を書けませんでした。')).toBeVisible();
	await expect(section.locator('.notebook-signature')).toHaveCount(0);
});

test('プレビューで総評を仮に生成しているあいだは署名を出さない', async ({ page }) => {
	await page.goto('/dev/wrapped?preview=generating');
	const section = review(page);
	await expect(section.getByText('総評を仮に生成しています。')).toBeVisible();
	await expect(section.locator('.notebook-signature')).toHaveCount(0);
});
