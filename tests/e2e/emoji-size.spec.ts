import { expect, test, type Page } from '@playwright/test';

// EMOJI-08 絵文字を選ぶときの大きさ。
const emoji = (name: string) => ({
	uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: 'did:plc:emoji-maker',
	name: `:${name}:`,
	url: `/api/emoji-asset/${name}`,
	mediaType: 'image/png',
});

async function mock(page: Page, size?: 'small' | 'medium' | 'large') {
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><circle cx="64" cy="64" r="60" fill="#f6a"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ items: [], emojis: [], records: [], drafts: [] }),
		}),
	);
	await page.addInitScript(
		([favorites, stored]) => {
			if (sessionStorage.getItem('emoji-size-seeded')) return;
			sessionStorage.setItem('emoji-size-seeded', '1');
			localStorage.setItem('nagi-locale', 'ja');
			localStorage.setItem('nagi:emoji-favorites:v1', JSON.stringify(favorites));
			if (stored) localStorage.setItem('nagi-emoji-size', stored as string);
		},
		[
			[
				{ kind: 'custom', emoji: emoji('neko') },
				{ kind: 'unicode', emoji: '😊' },
			],
			size,
		] as const,
	);
}

async function openPalette(page: Page) {
	await page.goto('/dev/e2e/emoji-size');
	const fixture = page.getByTestId('emoji-size-fixture');
	await fixture.getByRole('button', { name: 'リアクションする' }).click();
	return page.locator('.reaction-quick-picker');
}

const box = async (page: Page, selector: string) => {
	const rect = await page.locator(selector).first().boundingBox();
	if (!rect) throw new Error(`${selector} is not visible`);
	return rect;
};

test('既定の小は変更前の寸法のまま描く', async ({ page }) => {
	await mock(page);
	const palette = await openPalette(page);
	await expect(page.locator('html')).not.toHaveAttribute('data-emoji-size');
	expect((await box(page, '.reaction-quick-item')).height).toBe(38);
	expect((await box(page, '.reaction-quick-item .bluemoji-media')).height).toBe(25);
	expect((await palette.boundingBox())?.width).toBe(336);
	expect((await box(page, '.reaction-emoji')).height).toBe(42);
	expect((await box(page, '.reaction-image')).height).toBe(32);
});

test('外観で大を選ぶと、選ぶUIとリアクション表示が大きくなり、再読み込み後も残る', async ({
	page,
}) => {
	await mock(page);
	await page.goto('/settings/appearance');
	await page.getByRole('radio', { name: '大' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-emoji-size', 'large');
	await expect(page.getByText('この端末だけに保存されます。')).toBeVisible();

	const palette = await openPalette(page);
	await expect(page.locator('html')).toHaveAttribute('data-emoji-size', 'large');
	expect((await box(page, '.reaction-quick-item')).height).toBe(76);
	expect((await box(page, '.reaction-quick-item .bluemoji-media')).height).toBe(50);
	// 6列が入る幅まで広げる（PC幅）。
	expect((await palette.boundingBox())?.width).toBe(446);
	// リアクションの表示は、選ぶUIの中に相当する大きさ。
	expect(Math.round((await box(page, '.reaction-image')).height)).toBe(46);

	await palette.getByRole('button', { name: 'すべて見る' }).click();
	const picker = page.locator('.emoji-picker');
	await expect(picker).toBeVisible();
	expect((await picker.boundingBox())?.width).toBe(704);
	expect((await box(page, '.emoji-sort-item')).height).toBe(80);
});

test('スマホ幅で大きくしたパレットは列を減らす', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await mock(page, 'large');
	const palette = await openPalette(page);
	const width = (await palette.boundingBox())?.width ?? 0;
	expect(width).toBe(336);
	const columns = await palette
		.locator('.reaction-quick-grid')
		.first()
		.evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
	expect(columns).toBe(4);
});
