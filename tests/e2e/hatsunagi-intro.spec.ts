import { expect, test } from '@playwright/test';

const actor = { did: 'did:plc:intro-fixture', handle: 'intro.test', displayName: 'Fixture' };

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
	await page.clock.setFixedTime(new Date('2027-01-02T00:00:00Z'));
	await page.route('**/*', (route) => {
		const { hostname } = new URL(route.request().url());
		return hostname === '127.0.0.1' ? route.continue() : route.abort();
	});
	await page.route('**/xrpc/com.suibari.nagi.getOmikujiBoard?**', (route) =>
		route.fulfill({
			json: { year: 2027, rows: 3, knotsPerRow: 8, drawOpen: true, knots: [], reservedSlots: [] },
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.getOmikuji?**', (route) =>
		route.fulfill({
			json: {
				year: 2027,
				title: '合成大吉',
				items: [],
				commentStatus: 'ready',
				actor,
				slot: 0,
				tiedAt: '2027-01-01T00:00:00Z',
			},
		}),
	);
});

test('英語表示では初凪のページの紐と操作より上に文化紹介を1度だけ出す（SEASON-26）', async ({
	page,
}) => {
	await page.goto('/hatsunagi');
	const intro = page.getByText(/inspired by hatsumōde/);
	await expect(intro).toBeVisible();
	await expect(page.getByText(/everyone can read/i)).toHaveCount(1);
	const login = page.getByRole('link', { name: 'Sign in' }).last();
	await expect(login).toBeVisible();
	const introBox = await intro.boundingBox();
	const loginBox = await login.boundingBox();
	expect(introBox!.y).toBeLessThan(loginBox!.y);
});

test('英語表示ではシェアされたおみくじの紙より上に短い紹介を出す（SEASON-26）', async ({
	page,
}) => {
	await page.goto(`/hatsunagi/${actor.did}?year=2027`);
	const intro = page.getByText(/This is an omikuji, a paper fortune/);
	await expect(intro).toBeVisible();
	const share = page.getByRole('button', { name: /Bluesky/ }).first();
	await expect(share).toBeVisible();
	expect((await intro.boundingBox())!.y).toBeLessThan((await share.boundingBox())!.y);
});
