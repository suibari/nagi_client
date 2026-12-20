import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, query = '') {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.goto(`/dev/e2e/session-expiry${query}`);
}

test('quietly offers to log in again after the login ends (AUTH-22)', async ({ page }) => {
	await open(page);
	const notice = page.getByRole('complementary', {
		name: 'もう一度ログインすると、続きからお使いいただけます。',
	});
	await expect(notice).toBeVisible({ timeout: 20_000 });
	// 期限や理由を告げない。
	await expect(notice).not.toContainText('有効期限');
	await expect(notice).not.toContainText('2週間');
	await expect(notice).not.toContainText('alice.test');
	await expect(notice.getByRole('button', { name: 'もう一度ログイン' })).toBeVisible();

	await notice.getByRole('button', { name: '閉じる' }).click();
	await expect(notice).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem('nagi.oauth.expired'))).toBeNull();
	// 一覧には残し、あとからアカウントの欄でログインし直せる（AUTH-11）。
	expect(await page.evaluate(() => localStorage.getItem('nagi.accounts'))).toContain(
		'did:plc:account-a',
	);
});

test('names the account when the device has several (AUTH-22)', async ({ page }) => {
	await open(page, '?accounts=2');
	const notice = page.getByRole('complementary', {
		name: '@alice.test でもう一度ログインすると、続きからお使いいただけます。',
	});
	await expect(notice).toBeVisible({ timeout: 20_000 });
});
