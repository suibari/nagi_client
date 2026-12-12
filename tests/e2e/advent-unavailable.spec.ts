import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

test('表示できない人のカードの日は無地の飾りにし、押すと案内だけを出す（SEASON-15）', async ({
	page,
}) => {
	await page.goto('/dev/advent');
	await page.getByLabel('5日目を表示できない人のカードにする').check();
	const ornament = page.getByRole('button', { name: '12月5日（表示できないカード）' });
	await expect(ornament).toBeEnabled();
	await expect(ornament.locator('img')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /12月5日のカードを準備中/ })).toHaveCount(0);

	await ornament.hover();
	await page.waitForTimeout(1200);
	await expect(page.locator('.hover-card')).toHaveCount(0);

	await ornament.click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText('このカードは表示できません。')).toBeVisible();
	await expect(dialog.getByText(/ミュート/)).toHaveCount(0);
	await expect(dialog.getByRole('link')).toHaveCount(0);
	await expect(dialog.getByRole('button', { name: /シェア|Bluesky/ })).toHaveCount(0);
});

test('飾りのアバターが読み込めないときは頭文字にする', async ({ page }) => {
	await page.goto('/dev/advent');
	await page.getByLabel('6日目のアバターを読み込めなくする').check();
	const ornament = page.getByRole('button', { name: /^12月6日/ });
	await expect(ornament.locator('img')).toHaveCount(0);
	await expect(ornament.locator('.initial')).toHaveText('ユ');
});
