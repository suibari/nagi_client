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
	await expect(strip(page)).toHaveAccessibleName('いまのbotたん（自由時間）を大きく見る');
	// 帯は1枚の絵として出し、文字は出さない。
	await expect(strip(page)).toHaveText('');
	// 右下の角に展開アイコンを重ねる。
	const icon = await strip(page).locator('.bot-now-strip-expand').boundingBox();
	const outer = await strip(page).boundingBox();
	expect(outer!.x + outer!.width - (icon!.x + icon!.width)).toBeLessThan(12);
	expect(outer!.y + outer!.height - (icon!.y + icon!.height)).toBeLessThan(12);
	const img = strip(page).locator('img');
	await expect(img).toHaveCSS('image-rendering', 'pixelated');
	expect((await img.boundingBox())?.width).toBe(64);

	// 「フィード」の見出しの上に、フィードの幅いっぱいで置く。
	const heading = await page.getByRole('heading', { name: 'フィード', level: 1 }).boundingBox();
	const box = await strip(page).boundingBox();
	const card = await page.locator('.feed-tabs').boundingBox();
	expect(box!.y + box!.height).toBeLessThanOrEqual(heading!.y);
	expect(box!.height).toBeLessThanOrEqual(84);
	expect(Math.abs(box!.width - card!.width)).toBeLessThan(20);
	await page.screenshot({ path: 'test-results/bot-now-strip.png' });

	await strip(page).click();
	const expanded = page.locator('.bot-now-compact .bot-now');
	await expect(expanded).toBeVisible();
	await expect(expanded.locator('.bot-now-stage img')).toHaveAttribute('width', '128');
	await expect(expanded.locator('.bot-now-status')).toHaveText('自由時間');
	await expect(expanded.locator('time')).toBeVisible();
	const collapse = expanded.getByRole('button', { name: 'いまのbotたんを小さくする' });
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
	await expect(strip(page)).toBeVisible();
	expect(calls.spriteCalls()).toBe(1);
});

test('PC幅では帯を出さず、右サイドバーの枠に同じ状態を出す', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const calls = await setup(page);
	await page.goto('/global');
	await expect(sidebarCard(page)).toBeVisible();
	await expect(sidebarCard(page).locator('.bot-now-status')).toHaveText('自由時間');
	// 右サイドバーの枠の操作は、画像でシェアする操作（UI-18）だけ。
	await expect(sidebarCard(page).getByRole('button')).toHaveCount(1);
	await expect(sidebarCard(page).getByRole('button')).toHaveAccessibleName(
		'いまのbotたんを画像でシェアする',
	);
	await expect(strip(page)).toHaveCount(0);
	await page.screenshot({ path: 'test-results/bot-now-desktop.png' });

	// 幅をまたいでも、同じ取得結果を帯で出し、取り直さない。
	await page.setViewportSize({ width: 900, height: 900 });
	await expect(strip(page)).toHaveAccessibleName('いまのbotたん（自由時間）を大きく見る');
	// 見出しの無い /global では、タブの上に置く。
	const stripBox = await strip(page).boundingBox();
	const tabsBox = await page.locator('.feed-tabs').boundingBox();
	expect(stripBox!.y + stripBox!.height).toBeLessThanOrEqual(tabsBox!.y);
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

test('右サイドバーの枠から画像を作り、保存できる。共有できない端末では保存だけを出す', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await page.addInitScript(() => {
		// 画像ファイルを共有できない端末として扱う。
		Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
	});
	await setup(page);
	await page.goto('/global');
	const open = sidebarCard(page).getByRole('button', { name: 'いまのbotたんを画像でシェアする' });
	// シーンの右下の角に重ねる。
	const stage = await sidebarCard(page).locator('.bot-now-stage').boundingBox();
	const button = await open.boundingBox();
	expect(stage!.x + stage!.width - (button!.x + button!.width)).toBeLessThan(12);
	expect(stage!.y + stage!.height - (button!.y + button!.height)).toBeLessThan(12);

	await open.click();
	const dialog = page.getByRole('dialog', { name: 'いまのbotたんを画像でシェア' });
	await expect(dialog).toBeVisible();
	const preview = dialog.getByRole('img', { name: 'いまのbotたん（自由時間）の画像' });
	await expect(preview).toBeVisible();
	expect(await preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
	expect(await preview.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBe(675);
	await expect(dialog.getByRole('button', { name: '画像を共有' })).toHaveCount(0);

	const download = page.waitForEvent('download');
	await dialog.getByRole('button', { name: '画像を保存' }).click();
	expect((await download).suggestedFilename()).toMatch(/^nagi-bot-now-\d{8}-\d{4}\.png$/);

	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(open).toBeFocused();
});

test('帯を展開した枠から、画像ファイルを端末の共有シートへ渡す', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.addInitScript(() => {
		const shared: { names: string[]; types: string[]; keys: string[] }[] = [];
		(window as unknown as { __shared: typeof shared }).__shared = shared;
		Object.defineProperty(navigator, 'canShare', {
			value: (data: ShareData) => Boolean(data.files?.length),
			configurable: true,
		});
		Object.defineProperty(navigator, 'share', {
			value: async (data: ShareData) => {
				shared.push({
					names: (data.files ?? []).map((f) => f.name),
					types: (data.files ?? []).map((f) => f.type),
					keys: Object.keys(data).sort(),
				});
			},
			configurable: true,
		});
	});
	await setup(page);
	await page.goto('/feed');
	// 畳んだ帯には出さない。
	await expect(strip(page).getByRole('button', { name: /画像でシェア/ })).toHaveCount(0);
	await strip(page).click();
	const expanded = page.locator('.bot-now-compact .bot-now');
	await expanded.getByRole('button', { name: 'いまのbotたんを画像でシェアする' }).click();
	const dialog = page.getByRole('dialog', { name: 'いまのbotたんを画像でシェア' });
	await expect(dialog.getByRole('img')).toBeVisible();
	await dialog.getByRole('button', { name: '画像を共有' }).click();
	await expect
		.poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared))
		.toEqual([
			{
				names: [expect.stringMatching(/^nagi-bot-now-\d{8}-\d{4}\.png$/)],
				types: ['image/png'],
				// リンクや文面は付けない。
				keys: ['files', 'title'],
			},
		]);
	await expect(dialog.getByRole('alert')).toHaveCount(0);
});
