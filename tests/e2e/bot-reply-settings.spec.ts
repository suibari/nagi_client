import { expect, test, type Page } from '@playwright/test';

// PROFILE-02: 返信の確率と返事の長さは「リプライ設定」の1画面で選び、変えた項目だけを保存する。
async function open(page: Page, stored: Record<string, unknown> = {}) {
	const saved: unknown[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		if (method === 'com.suibari.nagi.getPreferences') return route.fulfill({ json: stored });
		if (method === 'com.suibari.nagi.putPreferences') {
			const body = route.request().postDataJSON();
			saved.push(body);
			return route.fulfill({ json: { ...stored, ...body } });
		}
		return route.fulfill({ json: {} });
	});
	await page.goto('/dev/e2e/bot-reply-settings');
	await expect(page.getByRole('radiogroup', { name: '返事の長さ' })).toBeVisible({
		timeout: 20_000,
	});
	return saved;
}

test('shows frequency and length together and saves only the changed length', async ({ page }) => {
	const saved = await open(page, { replyFreq: 60 });
	await expect(page.getByRole('slider', { name: '返信の確率' })).toHaveValue('60');
	await expect(page.getByRole('radio', { name: 'ふつう' })).toBeChecked();
	const save = page.getByRole('button', { name: '保存' });
	await expect(save).toBeDisabled();

	await page.getByRole('radio', { name: '短め' }).check();
	await save.click();
	await expect.poll(() => saved.length).toBe(1);
	expect(saved[0]).toEqual({ replyLength: 'short' });
	await expect(page.locator('.settings-status')).toHaveText('保存しました。');
	await expect(save).toBeDisabled();
});

test('saves frequency and length in one request when both change', async ({ page }) => {
	const saved = await open(page, { replyFreq: 100, replyLength: 'long' });
	await expect(page.getByRole('radio', { name: '長め' })).toBeChecked();
	await page.getByRole('slider', { name: '返信の確率' }).fill('30');
	await page.getByRole('radio', { name: 'ふつう' }).check();
	await page.getByRole('button', { name: '保存' }).click();
	await expect.poll(() => saved.length).toBe(1);
	expect(saved[0]).toEqual({ replyFreq: 30, replyLength: 'normal' });
});

test('redirects the old reply frequency URL to the reply settings page', async ({ page }) => {
	await page.goto('/settings/bot-reply-freq');
	await expect(page).toHaveURL(/\/settings\/bot-reply$/, { timeout: 20_000 });
});
