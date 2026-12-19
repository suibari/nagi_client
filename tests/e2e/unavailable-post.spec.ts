import { expect, test } from '@playwright/test';

test('marks posts from inactive accounts as unavailable without calling them deleted', async ({
	page,
}) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	await page.goto('/dev/e2e/unavailable-post');
	const notices = page.locator('.post-unavailable');
	// 停止中の返信・削除された返信・停止中の自分の投稿・停止中の投稿の引用（FEED-28）。
	await expect(notices).toHaveCount(4, { timeout: 20_000 });
	await expect(notices.filter({ hasText: 'この投稿は表示できません' })).toHaveCount(3);
	await expect(notices.filter({ hasText: 'この投稿は削除されました' })).toHaveCount(1);
	await expect(page.locator('.post-unavailable.warning')).toHaveCount(0);
	await expect(page.getByText('投稿の正本はあなたのPDSに残っています。')).toHaveCount(0);
});
