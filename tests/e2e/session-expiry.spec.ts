import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, state: 'expired' | 'reminder') {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.goto(`/dev/e2e/session-expiry?state=${state}`);
}

test('explains an expired login and offers to log in again (AUTH-22)', async ({ page }) => {
	await open(page, 'expired');
	const notice = page.getByRole('complementary', {
		name: '@alice.test のログインの有効期限が切れました',
	});
	await expect(notice).toBeVisible({ timeout: 20_000 });
	await expect(notice).toContainText('ご利用のサーバーの決まりで');
	await expect(notice).toContainText('今の画面に戻ります');
	await expect(notice).not.toContainText('PDS');
	await expect(notice.getByRole('button', { name: 'もう一度ログイン' })).toBeVisible();

	await notice.getByRole('button', { name: '閉じる' }).click();
	await expect(notice).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem('nagi.oauth.expired'))).toBeNull();
	// 一覧には残し、あとからアカウントの欄でログインし直せる（AUTH-11）。
	expect(await page.evaluate(() => localStorage.getItem('nagi.accounts'))).toContain(
		'did:plc:account-a',
	);
});

test('reminds before the login expires and hides it after dismissing (AUTH-23)', async ({
	page,
}) => {
	await open(page, 'reminder');
	const notice = page.getByRole('complementary', { name: 'ログインの有効期限が近づいています' });
	await expect(notice).toBeVisible({ timeout: 20_000 });
	await expect(notice.getByRole('button', { name: '今ログインし直す' })).toBeVisible();

	await notice.getByRole('button', { name: 'あとで' }).click();
	await expect(notice).toHaveCount(0);
});
