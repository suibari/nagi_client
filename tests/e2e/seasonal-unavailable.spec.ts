import { expect, test } from '@playwright/test';

const actor = {
	did: 'did:plc:avatar-fixture',
	handle: 'avatar.test',
	displayName: '合成データ',
	avatar: 'http://127.0.0.1:9/missing-avatar.png',
};
const board = (knots: unknown[]) => ({
	year: 2027,
	rows: 3,
	knotsPerRow: 8,
	drawOpen: true,
	knots,
	reservedSlots: [],
});

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.clock.setFixedTime(new Date('2027-01-02T00:00:00Z'));
	await page.route('**/*', (route) => {
		const { hostname, port } = new URL(route.request().url());
		return hostname === '127.0.0.1' && port !== '9' ? route.continue() : route.abort();
	});
});

test('使えないアカウントのおみくじは紐に無地の紙として残し、押すと案内だけを出す（SEASON-17）', async ({
	page,
}) => {
	await page.route('**/xrpc/com.suibari.nagi.getOmikujiBoard?**', (route) =>
		route.fulfill({ json: board([{ slot: 2, unavailable: true }]) }),
	);
	let paperReads = 0;
	await page.route('**/xrpc/com.suibari.nagi.getOmikuji?**', (route) => {
		paperReads++;
		return route.fulfill({ json: { unavailable: true } });
	});
	await page.goto('/hatsunagi');
	const slip = page.getByRole('button', { name: '表示できないおみくじ' });
	await expect(slip).toBeVisible();
	await expect(slip.locator('.avatar')).toHaveCount(0);
	await slip.click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText('このおみくじは表示できません。')).toBeVisible();
	await expect(dialog.getByText(/ミュート/)).toHaveCount(0);
	await expect(dialog.getByRole('button', { name: /シェア|Bluesky/ })).toHaveCount(0);
	expect(paperReads).toBe(0);
});

test('使えないアカウントのおみくじの公開URLは中身を出さない（SEASON-17）', async ({ page }) => {
	await page.route('**/xrpc/com.suibari.nagi.getOmikuji?**', (route) =>
		route.fulfill({ json: { unavailable: true } }),
	);
	await page.goto(`/hatsunagi/${actor.did}?year=2027`);
	await expect(page.getByText('このおみくじは表示できません。')).toBeVisible();
	await expect(page.getByRole('button', { name: /シェア|Bluesky/ })).toHaveCount(0);
});

test('アバターが縮小版も原寸も読めないときは頭文字にする', async ({ page }) => {
	await page.route('**/xrpc/com.suibari.nagi.getOmikujiBoard?**', (route) =>
		route.fulfill({ json: board([{ slot: 2, actor }]) }),
	);
	await page.goto('/hatsunagi');
	const face = page.getByRole('button', { name: '合成データさんのおみくじ' }).locator('.avatar');
	await expect(face.locator('img')).toHaveCount(0);
	await expect(face).toHaveText('合');
});
