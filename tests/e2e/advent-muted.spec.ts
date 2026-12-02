import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

test('ミュートした相手のカードの日は無地の飾りにし、押すと案内だけを出す（SEASON-03）', async ({
	page,
}) => {
	await page.goto('/dev/advent');
	await page.getByLabel('3日目をミュートした相手のカードにする').check();
	const ornament = page.getByRole('button', { name: '12月3日（ミュートしている人のカード）' });
	await expect(ornament).toBeEnabled();
	await expect(ornament.locator('img')).toHaveCount(0);
	await expect(page.getByRole('button', { name: /12月3日のカードを準備中/ })).toHaveCount(0);

	// 名刺は待ち時間のあとに出るので、待ってから出ていないことを見る。
	await ornament.hover();
	await page.waitForTimeout(1200);
	await expect(page.locator('.hover-card')).toHaveCount(0);

	await ornament.click();
	const dialog = page.getByRole('dialog');
	await expect(
		dialog.getByText('ミュートしている人のカードのため表示していません。'),
	).toBeVisible();
	await expect(dialog.getByRole('link')).toHaveCount(0);
	await expect(dialog.getByRole('button', { name: /シェア|Bluesky/ })).toHaveCount(0);
	await dialog.getByRole('button', { name: '閉じる' }).click();
	await expect(dialog).toHaveCount(0);
});
