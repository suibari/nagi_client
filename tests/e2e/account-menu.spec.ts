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
	// AUTH-11。削除のボタンは設定画面だけに置く。
	await expect(menu.getByRole('button', { name: /一覧から削除/ })).toHaveCount(0);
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

test('removes another account from this device in the settings page', async ({ page }) => {
	await open(page);
	const group = page.locator('.settings-account-actions');
	const rows = group.locator('.settings-account-row');
	await expect(rows).toHaveCount(2);
	// 使用中のアカウントは、この端末から削除できない（ログアウトで外す）。
	await expect(rows.first().getByRole('button', { name: /一覧から削除/ })).toHaveCount(0);
	const remove = group.getByRole('button', { name: 'ボブをこの端末の一覧から削除します' });
	await expect(remove).toHaveText('この端末から削除');
	await expect(group.getByText('アカウント自体は削除されません。')).toBeVisible();

	await remove.click();
	await expect(rows).toHaveCount(1);
	await expect(rows.first()).toContainText('アリス');
	await expect(group.getByRole('button', { name: /一覧から削除/ })).toHaveCount(0);
	await expect(group.getByText('アカウント自体は削除されません。')).toHaveCount(0);
	expect(
		await page.evaluate(() =>
			JSON.parse(localStorage.getItem('nagi.accounts') ?? '[]').map(
				(account: { did: string }) => account.did,
			),
		),
	).toEqual(['did:plc:account-a']);

	await page.getByRole('button', { name: 'アカウントのメニュー' }).click();
	await expect(
		page.getByRole('menu', { name: 'アカウントのメニュー' }).getByRole('menuitem'),
	).toHaveCount(3);
});

test('切り替えに失敗したら、接続できないサーバーを名指しする（AUTH-12・UI-24）', async ({
	page,
}) => {
	// 保存したセッションの無いアカウント。認可へ進み、DID の文書の取得先に届かない。
	const carol = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa';
	await page.addInitScript((did) => {
		const accounts = JSON.parse(localStorage.getItem('nagi.accounts') ?? '[]');
		if (!accounts.some((account: { did: string }) => account.did === did))
			localStorage.setItem(
				'nagi.accounts',
				JSON.stringify([...accounts, { did, handle: 'carol.test', displayName: 'キャロル' }]),
			);
	}, carol);
	await page.route('https://plc.directory/**', (route) => route.abort('connectionrefused'));
	await open(page);
	const group = page.locator('.settings-account-actions');
	await group.locator('.settings-account-choice', { hasText: 'キャロル' }).click();
	await expect(group.getByRole('alert')).toHaveText(
		'切り替えられませんでした。Blueskyのサーバー（plc.directory）に接続できないため、時間をおいて、もう一度お試しください。',
		{ timeout: 20_000 },
	);
});
