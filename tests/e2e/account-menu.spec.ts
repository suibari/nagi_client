import { expect, test, type Page } from '@playwright/test';

async function open(page: Page) {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.goto('/dev/e2e/account-menu');
	await expect(page.getByRole('button', { name: 'アカウントのメニュー' })).toBeVisible({
		timeout: 20_000,
	});
}

test('opens the account menu with registered accounts, add and log out in order', async ({
	page,
}) => {
	await open(page);
	const trigger = page.getByRole('button', { name: 'アカウントのメニュー' });
	await trigger.click();
	const menu = page.getByRole('menu', { name: 'アカウントのメニュー' });
	const items = menu.getByRole('menuitem');
	await expect(items).toHaveCount(4);
	await expect(items.nth(0)).toContainText('アリス');
	await expect(items.nth(0)).toHaveAttribute('aria-current', 'true');
	await expect(items.nth(1)).toContainText('ボブ');
	await expect(items.nth(2)).toHaveText('アカウントを追加');
	await expect(items.nth(3)).toHaveText('ログアウト');
	await expect(items.nth(0)).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	await expect(trigger).toBeFocused();
});

test('lists the same account choices in the settings page', async ({ page }) => {
	await open(page);
	const group = page.locator('.settings-account-actions');
	await expect(group.locator('.settings-account-choice')).toHaveCount(2);
	await expect(group.locator('.settings-account-choice').first()).toContainText('アリス');
	await expect(group.getByRole('button', { name: /アカウントを追加/ })).toBeVisible();
	await expect(group.getByRole('button', { name: /ログアウト/ })).toBeVisible();
});
