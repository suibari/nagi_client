import { expect, test, type Page } from '@playwright/test';

// 1×1 の透過 PNG。表示の大きさは width / height 属性で決まる。
const PIXEL =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

async function setup(
	page: Page,
	options: { sprite?: boolean; weather?: 'sunny' | 'rainy' | 'snowy' | null } = {},
) {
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
								...(options.weather !== undefined && { weather: options.weather }),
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

test('右サイドバーの枠から画像を作って保存でき、ゲストがNagiに投稿を押すとログインへ案内する', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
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
	// 操作は「Nagiに投稿」と「画像を保存」の2つで、端末の共有シートは使わない。
	await expect(dialog.locator('.card-actions').getByRole('button')).toHaveText([
		'Nagiに投稿',
		'画像を保存',
	]);

	const download = page.waitForEvent('download');
	await dialog.getByRole('button', { name: '画像を保存' }).click();
	expect((await download).suggestedFilename()).toMatch(/^nagi-bot-now-\d{8}-\d{4}\.png$/);

	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(open).toBeFocused();

	await open.click();
	await expect(dialog.getByRole('img')).toBeVisible();
	await dialog.getByRole('button', { name: 'Nagiに投稿' }).click();
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByText('ログインするとNagiでシェアできます')).toBeVisible();
});

test('帯を展開した枠にも画像でシェアする操作を出し、畳んだ帯には出さない', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await setup(page);
	await page.goto('/feed');
	await expect(strip(page).getByRole('button', { name: /画像でシェア/ })).toHaveCount(0);
	await strip(page).click();
	const expanded = page.locator('.bot-now-compact .bot-now');
	await expanded.getByRole('button', { name: 'いまのbotたんを画像でシェアする' }).click();
	const dialog = page.getByRole('dialog', { name: 'いまのbotたんを画像でシェア' });
	await expect(dialog.getByRole('img')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Nagiに投稿' })).toBeEnabled();
});

async function setupLoggedIn(page: Page, scope?: 'kossori' | 'feed') {
	await page.addInitScript((value) => {
		localStorage.setItem('nagi-locale', 'ja');
		if (value) localStorage.setItem('nagi-last-post-scope', value);
	}, scope);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.goto('/dev/e2e/bot-now-share');
	await page.getByRole('button', { name: 'いまのbotたんを画像でシェアする' }).click();
	const dialog = page.getByRole('dialog', { name: 'いまのbotたんを画像でシェア' });
	await expect(dialog.getByRole('img')).toBeVisible();
	await dialog.getByRole('button', { name: 'Nagiに投稿' }).click();
	await expect(dialog).toHaveCount(0);
	const composer = page.getByRole('dialog').last();
	await expect(composer).toBeVisible();
	return composer;
}

test('ログイン中にNagiに投稿を押すと、画像を添付し文面を編集できる投稿欄が開く', async ({
	page,
}) => {
	const composer = await setupLoggedIn(page);
	await expect(composer.getByLabel('画像の説明（任意）')).toHaveValue(
		'いまのbotたん（自由時間）の画像',
	);
	const text = composer.getByRole('textbox').first();
	await expect(text).toHaveText('いまのbotたん（自由時間）');
	// 本文は入力欄の文字なので、そのまま書き換えられる。
	await text.click();
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.type('いまのbotたん、のんびりしてる');
	await expect(text).toHaveText('いまのbotたん、のんびりしてる');
});

test('最後の投稿範囲がこっそりでも、書きかけが無ければフィードに切り替えて画像を添付する', async ({
	page,
}) => {
	const composer = await setupLoggedIn(page, 'kossori');
	await expect(composer.getByLabel('画像の説明（任意）')).toHaveCount(1);
	await expect(composer.getByRole('button', { name: /投稿範囲：/ })).not.toHaveAccessibleName(
		/こっそり/,
	);
});

const weather = (page: Page, scope: string) => page.locator(`${scope} .bot-now-weather`);

test('雨の日は枠・帯・展開した枠の空に雨粒が落ち、ドット絵より奥に描く', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await setup(page, { weather: 'rainy' });
	await page.goto('/global');
	const sidebar = weather(page, '.sidebar-right .bot-now');
	await expect(sidebar).toHaveClass(/\brain\b/);
	await expect(sidebar).toHaveAttribute('aria-hidden', 'true');
	const drop = sidebar.locator('span').first();
	await expect(drop).toHaveCSS('animation-name', /bot-now-rain$/);
	await expect(drop).toHaveCSS('animation-play-state', 'running');
	// ドット絵（img）は雨の層より後に並び、上に重なる。
	const imgAfter = await sidebarCard(page)
		.locator('.bot-now-stage')
		.evaluate((stage) => {
			const layer = stage.querySelector('.bot-now-weather')!;
			const img = stage.querySelector('img')!;
			return Boolean(layer.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING);
		});
	expect(imgAfter).toBe(true);

	// 曇り空にして、太陽・月・星は隠す。
	const sky = sidebarCard(page).locator('.bot-now-sky');
	await expect(sky.locator('svg')).toHaveCount(0);
	await expect(sky.locator('rect')).toHaveCount(0);
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(weather(page, '.bot-now-strip')).toHaveClass(/\brain\b/);
	await strip(page).click();
	await expect(weather(page, '.bot-now-compact .bot-now')).toHaveClass(/\brain\b/);
});

test('雪の日は雪が舞う', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await setup(page, { weather: 'snowy' });
	await page.goto('/feed');
	const layer = weather(page, '.bot-now-strip');
	await expect(layer).toHaveClass(/\bsnow\b/);
	await expect(layer.locator('span').first()).toHaveCSS('animation-name', /bot-now-snow$/);
});

for (const value of ['sunny', null, undefined] as const) {
	test(`天気が ${String(value)} のときは何も降らない`, async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await setup(page, { weather: value });
		await page.goto('/feed');
		await expect(strip(page).locator('img')).toBeVisible();
		await expect(page.locator('.bot-now-weather')).toHaveCount(0);
		// 晴れの空では時刻どおり太陽か月が出る。
		await expect(strip(page).locator('.bot-now-sky svg').first()).toBeAttached();
	});
}

test('動きを減らす設定では雨粒を止めて表示する', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 390, height: 844 });
	await setup(page, { weather: 'rainy' });
	await page.goto('/feed');
	const drops = weather(page, '.bot-now-strip').locator('span');
	await expect(drops.first()).toHaveCSS('animation-name', 'none');
	// 止めても上端の外にそろって隠れず、空に散らばって見える。
	const tops = await drops.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
	expect(new Set(tops.map(Math.round)).size).toBeGreaterThan(5);
});

/** 画像の見本から、正午の太陽の中心と空の左上の色を読む（UI-18 の画像は hour=12 で作る）。 */
async function sharedImagePixels(page: Page, weatherValue: 'sunny' | 'rainy' | 'snowy') {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({ json: { items: [], folders: [], uris: [], drafts: [] } }),
	);
	await page.route('**/api/bot-sprite', (route) =>
		route.fulfill({
			json: {
				sprite: {
					id: 1,
					status: 'FreeTime',
					weather: weatherValue,
					image: PIXEL,
					width: 128,
					height: 128,
					updatedAt: '2026-12-10T03:00:00.000Z',
				},
			},
		}),
	);
	await page.goto('/dev/e2e/bot-now-share');
	// 右サイドバーの枠は現在時刻なので、hour=12 に固定した見本の枠から開く。
	await page
		.getByTestId('bot-now-share-fixture')
		.getByRole('button', { name: 'いまのbotたんを画像でシェアする' })
		.click();
	const preview = page.getByRole('dialog').getByRole('img');
	await expect(preview).toBeVisible();
	return preview.evaluate(async (img: HTMLImageElement) => {
		await img.decode();
		const canvas = document.createElement('canvas');
		canvas.width = img.naturalWidth;
		canvas.height = img.naturalHeight;
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(img, 0, 0);
		const at = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
		// 雨粒・雪の白い点の数（上半分の空だけを数え、札と絵を含めない）。
		const sky = ctx.getImageData(0, 0, canvas.width, 300).data;
		let white = 0;
		for (let i = 0; i < sky.length; i += 4) {
			if (sky[i] > 225 && sky[i + 1] > 225 && sky[i + 2] > 225) white++;
		}
		return { sun: at(600, 44), sky: at(2, 2), white };
	});
}

test('画像でシェアする画像にも天気を描く：晴は太陽、雨・雪は曇り空に粒を描いて太陽を隠す', async ({
	browser,
}) => {
	const shoot = async (value: 'sunny' | 'rainy' | 'snowy') => {
		const page = await browser.newPage();
		try {
			return await sharedImagePixels(page, value);
		} finally {
			await page.close();
		}
	};
	const sunny = await shoot('sunny');
	expect(sunny.sun).toEqual([255, 243, 176]);
	expect(sunny.white).toBe(0);
	const blueness = (c: number[]) => c[2] - c[0];

	for (const value of ['rainy', 'snowy'] as const) {
		const pixels = await shoot(value);
		expect(pixels.sun).not.toEqual([255, 243, 176]);
		// 晴れの青空より灰色に寄り、暗い。
		expect(blueness(pixels.sky)).toBeLessThan(blueness(sunny.sky) / 2);
		expect(pixels.sky[2]).toBeLessThan(sunny.sky[2]);
		expect(pixels.white).toBeGreaterThan(0);
	}
});
