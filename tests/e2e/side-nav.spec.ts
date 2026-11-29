import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

test('もっと見るのポップアップをキーボードとクリックで開閉できる（UI-09）', async ({ page }) => {
	await page.goto('/feed');
	const sidebar = page.locator('.sidebar-left');
	await expect(sidebar.locator('a[href="/radio"]')).toHaveCount(0);
	const more = sidebar.getByRole('button', { name: 'もっと見る' });
	const radio = page.getByRole('menuitem', { name: 'ラジオ' });
	// hydration 前のクリックは捨てられるので、開くまで押し直す。
	await expect(async () => {
		if (!(await radio.isVisible())) await more.click();
		await expect(radio).toBeVisible({ timeout: 500 });
	}).toPass();
	await expect(radio).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(radio).toBeHidden();
	await expect(more).toBeFocused();

	await more.click();
	await page.locator('main').click({ position: { x: 5, y: 5 } });
	await expect(radio).toBeHidden();

	await more.click();
	await radio.click();
	await expect(page).toHaveURL(/\/(radio|login)/);
});

test('Space は Nagi Space を新しいタブで開くリンク（UI-10）', async ({ page }) => {
	await page.goto('/feed');
	const space = page.locator('.sidebar-left').getByRole('link', { name: 'Space' });
	await expect(space).toHaveAttribute('href', 'https://nagi-space.suibari.com/');
	await expect(space).toHaveAttribute('target', '_blank');
	await expect(space).toHaveAttribute('rel', 'noopener');
	await expect(
		page.locator('.sidebar-left').getByRole('link', { name: 'ゼンカツ！', exact: true }),
	).toBeVisible();
});
