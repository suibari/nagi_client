import { expect, test, type Page } from '@playwright/test';

// 1×1 の透過 PNG。表示の大きさは width / height 属性で決まる。
const PIXEL =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function setup(page: Page, options: { sprite?: boolean } = {}) {
	let spriteCalls = 0;
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: { items: [], cards: [], folders: [], uris: [], actors: [], count: 0, drafts: [] },
		}),
	);
	await page.route('**/api/bot-sprite', (route) => {
		spriteCalls++;
		return route.fulfill({
			json: {
				sprite:
					options.sprite === false
						? null
						: {
								id: 1,
								status: 'FreeTime',
								image: PIXEL,
								width: 128,
								height: 128,
								updatedAt: '2026-12-08T08:40:08.633Z',
							},
			},
		});
	});
	return { spriteCalls: () => spriteCalls };
}

const strip = (page: Page) => page.locator('.bot-now-strip');
const sidebarCard = (page: Page) => page.locator('.sidebar-right .bot-now');

test('スマホ幅ではタブの直下に帯を出し、押すと大きなシーンに展開して畳める', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const calls = await setup(page);
	await page.goto('/feed');
	await expect(strip(page)).toBeVisible();
	await expect(strip(page)).toHaveAttribute('aria-expanded', 'false');
	await expect(strip(page)).toContainText('自由時間');
	await expect(strip(page).locator('time')).toHaveText('12/8 17:40');
	const img = strip(page).locator('img');
	await expect(img).toHaveCSS('image-rendering', 'pixelated');
	expect((await img.boundingBox())?.width).toBe(64);

	// タブのすぐ下に置き、高さは1行に収める。
	const tabs = await page.locator('.feed-tabs').boundingBox();
	const box = await strip(page).boundingBox();
	expect(box!.y - (tabs!.y + tabs!.height)).toBeLessThan(20);
	expect(box!.height).toBeLessThanOrEqual(80);
	await page.screenshot({ path: 'test-results/bot-now-strip.png' });

	await strip(page).click();
	const card = page.locator('.bot-now-compact .bot-now');
	await expect(card).toBeVisible();
	await expect(card.locator('.bot-now-stage img')).toHaveAttribute('width', '128');
	await expect(card.locator('.bot-now-status')).toHaveText('自由時間');
	const collapse = card.getByRole('button', { name: 'いまのbotたんを小さくする' });
	await expect(collapse).toBeFocused();
	await page.screenshot({ path: 'test-results/bot-now-expanded.png' });

	await collapse.click();
	await expect(strip(page)).toBeVisible();
	await expect(strip(page)).toBeFocused();
	await expect(sidebarCard(page)).toBeHidden();
	expect(calls.spriteCalls()).toBe(1);

	// タブを切り替えても帯は同じ位置に残り、取り直さない。
	await page.locator('.feed-tabs').getByRole('link', { name: 'グローバル' }).click();
	await expect(page).toHaveURL(/tab=global/);
	await expect(strip(page)).toContainText('自由時間');
	expect(calls.spriteCalls()).toBe(1);
});

test('PC幅では帯を出さず、右サイドバーの枠に同じ状態を出す', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const calls = await setup(page);
	await page.goto('/global');
	await expect(sidebarCard(page)).toBeVisible();
	await expect(sidebarCard(page).locator('.bot-now-status')).toHaveText('自由時間');
	await expect(sidebarCard(page).getByRole('button')).toHaveCount(0);
	await expect(strip(page)).toHaveCount(0);
	await page.screenshot({ path: 'test-results/bot-now-desktop.png' });

	// 幅をまたいでも、同じ取得結果を帯で出し、取り直さない。
	await page.setViewportSize({ width: 900, height: 900 });
	await expect(strip(page)).toContainText('自由時間');
	await expect(sidebarCard(page)).toHaveCount(0);
	await page.screenshot({ path: 'test-results/bot-now-tablet.png' });
	expect(calls.spriteCalls()).toBe(1);
});

test('絵が無いときは帯を出さない', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const calls = await setup(page, { sprite: false });
	await page.goto('/feed');
	await expect.poll(() => calls.spriteCalls()).toBe(1);
	await expect(page.locator('.feed-tabs')).toBeVisible();
	await expect(page.locator('.bot-now-compact')).toHaveCount(0);
});
