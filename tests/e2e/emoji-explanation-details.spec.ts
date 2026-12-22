import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

const NEKO = 'at://did:plc:emoji-maker/blue.moji.collection.item/neko';
const NEKO_JA = 'ねこが好きな気持ちを伝えたいときに使う絵文字だよ。';
const NEKO_EN = '"Neko" means "cat." Use it when you want to share your love for cats.';
const NEKO_LONG_JA = 'ねこが好きな気持ちを伝えたいときに使う絵文字だよ。わたしもねこ大好き！';
const NEKO_LONG_EN =
	'"Neko" means "cat." Use it when you want to share your love for cats. I love cats too!';
const PAGE = '/dev/e2e/emoji-explanations';

async function mock(page: Page, { locale = 'ja', failCard = false } = {}) {
	const cardRequests: string[] = [];
	const calls: string[] = [];
	await page.addInitScript((locale) => localStorage.setItem('nagi-locale', locale), locale);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#e88"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		calls.push(method);
		const explanation = {
			short: { ja: NEKO_JA, en: NEKO_EN },
			long: { ja: NEKO_LONG_JA, en: NEKO_LONG_EN },
		};
		if (method === 'com.suibari.nagi.getEmojiExplanations') {
			const uris = url.searchParams.getAll('uris');
			return route.fulfill({
				json: {
					explanations: uris.filter((uri) => uri === NEKO).map((uri) => ({ uri, ...explanation })),
				},
			});
		}
		if (method === 'com.suibari.nagi.getEmojiCard') {
			const uri = url.searchParams.get('uri') ?? '';
			cardRequests.push(uri);
			if (failCard) return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
			const name = uri.split('/').pop() ?? '';
			return route.fulfill({
				json: {
					emoji: {
						uri,
						cid: `bafy-${name}`,
						did: 'did:plc:emoji-maker',
						name: `:${name}:`,
						url: `/api/emoji-asset/did:plc:emoji-maker/${name}/bafy-${name}`,
						mediaType: 'image/png',
					},
					author: {
						did: 'did:plc:emoji-maker',
						handle: 'maker.nagi.example',
						displayName: 'えもじ職人',
					},
					...(uri === NEKO ? { explanation } : {}),
					similar: [],
				},
			});
		}
		if (method === 'com.suibari.nagi.getEmojiComments')
			return route.fulfill({ json: { comments: [] } });
		return route.fulfill({ json: {} });
	});
	return { cardRequests, calls };
}

const post = (page: Page) => page.getByTestId('post');
const bodyEmoji = (page: Page, name: string) =>
	post(page)
		.locator('.inline-bluemoji-trigger')
		.filter({ has: page.locator(`img[alt="${name}"]`) });
const tooltip = (page: Page) => page.getByRole('tooltip');
const detailsButton = (page: Page) => page.getByRole('button', { name: ':neko: をくわしく見る' });
const cardDialog = (page: Page) => page.locator('dialog.emoji-card-dialog');

test('PCでホバーした吹き出しへ移って「くわしく見る」を押すと、詳細を開く（EMOJI-09・EMOJI-16）', async ({
	page,
}) => {
	const { cardRequests } = await mock(page);
	await page.goto(PAGE);
	await bodyEmoji(page, 'neko').hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	// 説明の部分だけが tooltip で、入口は tooltip の外に置く。
	await expect(tooltip(page).getByRole('button')).toHaveCount(0);
	await expect(bodyEmoji(page, 'neko')).toHaveAttribute(
		'aria-describedby',
		'emoji-explanation-popover',
	);
	const button = detailsButton(page);
	await expect(button).toHaveText('くわしく見る');
	// ホバーが外れても、吹き出しへ移る間は閉じない。
	const box = await button.boundingBox();
	if (!box) throw new Error('details button is not visible');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
	await page.waitForTimeout(500);
	await expect(button).toBeVisible();
	await button.click();
	const dialog = cardDialog(page);
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('heading', { name: ':neko:' })).toBeVisible();
	// 長い版は詳細の取得で届く。
	await expect(dialog).toContainText(NEKO_LONG_JA);
	await expect(dialog).toContainText('えもじ職人');
	await expect(tooltip(page)).toHaveCount(0);
	await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
	expect(cardRequests).toEqual([NEKO]);
	await dialog.getByRole('button', { name: '閉じる' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(bodyEmoji(page, 'neko')).toBeFocused();
});

test('吹き出しから離れれば閉じる', async ({ page }) => {
	await mock(page);
	await page.goto(PAGE);
	await bodyEmoji(page, 'neko').hover();
	const button = detailsButton(page);
	await expect(button).toBeVisible();
	await button.hover();
	await page.mouse.move(0, 0);
	await expect(tooltip(page)).toHaveCount(0);
});

test('キーボードでは Tab で「くわしく見る」へ移り、Shift+Tab で戻り、もう一度の Tab で次へ進む', async ({
	page,
}) => {
	const { cardRequests } = await mock(page);
	await page.goto(PAGE);
	await bodyEmoji(page, 'neko').focus();
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Tab');
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await page.keyboard.press('Tab');
	await expect(detailsButton(page)).toBeFocused();
	await expect(tooltip(page)).toBeVisible();
	await page.keyboard.press('Shift+Tab');
	await expect(bodyEmoji(page, 'neko')).toBeFocused();
	await expect(tooltip(page)).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(detailsButton(page)).toBeFocused();
	// 吹き出しから先へ進むと、絵文字の次の要素（解説の無い絵文字）へ移って、その解説に替わる。
	await page.keyboard.press('Tab');
	await expect(bodyEmoji(page, 'plain')).toBeFocused();
	await expect(tooltip(page)).toContainText(':plain:');
	// Esc で吹き出しを閉じても、フォーカスは絵文字に残る。
	await page.keyboard.press('Shift+Tab');
	await expect(bodyEmoji(page, 'neko')).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(detailsButton(page)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(tooltip(page)).toHaveCount(0);
	await expect(bodyEmoji(page, 'neko')).toBeFocused();
	// Enter で詳細を開き、Esc で閉じると絵文字へ戻る。
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await page.keyboard.press('Enter');
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
	await page.keyboard.press('Escape');
	await expect(cardDialog(page)).toHaveCount(0);
	await expect(bodyEmoji(page, 'neko')).toBeFocused();
	expect(cardRequests).toEqual([NEKO]);
});

test('英語表示では入口と詳細を英語で出す', async ({ page }) => {
	await mock(page, { locale: 'en' });
	await page.goto(PAGE);
	await bodyEmoji(page, 'neko').hover();
	const button = page.getByRole('button', { name: 'See details of :neko:' });
	await expect(button).toHaveText('See details');
	await button.click();
	await expect(cardDialog(page)).toContainText(NEKO_LONG_EN);
});

test('詳細の取得に失敗したら、吹き出しの短い版を出し、再試行を示す', async ({ page }) => {
	await mock(page, { failCard: true });
	await page.goto(PAGE);
	await bodyEmoji(page, 'neko').hover();
	await detailsButton(page).click();
	const dialog = cardDialog(page);
	await expect(dialog.locator('[data-part="failure"]')).toBeVisible();
	await expect(dialog.locator('[data-part="explanation"]')).toContainText(NEKO_JA);
	await expect(dialog.getByRole('button', { name: 'もう一度' })).toBeVisible();
});

test('リアクションの右クリックメニューからも詳細を開ける', async ({ page }) => {
	const { cardRequests } = await mock(page);
	await page.goto(PAGE);
	await post(page).getByRole('button', { name: /neko/ }).click({ button: 'right' });
	const menu = page.getByRole('menu');
	await expect(menu).toContainText(NEKO_JA);
	await expect(menu.getByRole('menuitem').first()).toHaveText('くわしく見る');
	await menu.getByRole('menuitem', { name: 'くわしく見る' }).click();
	await expect(menu).toHaveCount(0);
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
	expect(cardRequests).toEqual([NEKO]);
});

async function touchContext(browser: Browser) {
	const context = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 800 },
	});
	const page = await context.newPage();
	const cdp = await context.newCDPSession(page);
	const touch = async (target: Locator, holdMs = 60) => {
		const box = await target.boundingBox();
		if (!box) throw new Error('target is not visible');
		const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
		await page.waitForTimeout(holdMs);
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	};
	return { context, page, touch };
}

test('タッチでは本文の絵文字をタップした吹き出しから詳細を開け、投稿は開かない', async ({
	browser,
}) => {
	const { context, page, touch } = await touchContext(browser);
	const { calls } = await mock(page);
	await page.goto(PAGE);
	await touch(bodyEmoji(page, 'neko'));
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await touch(detailsButton(page));
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
	await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
	expect(calls.some((call) => /putRecord|createRecord|deleteRecord/.test(call))).toBe(false);
	await context.close();
});

test('タッチでリアクションを長押ししたメニューから詳細を開け、付け外ししない', async ({
	browser,
}) => {
	const { context, page, touch } = await touchContext(browser);
	const { calls } = await mock(page);
	await page.goto(PAGE);
	const reaction = post(page).getByRole('button', { name: /neko/ });
	await expect(reaction).toHaveAttribute('aria-pressed', 'false');
	await touch(reaction, 700);
	const menu = page.getByRole('menu');
	await expect(menu).toContainText(NEKO_JA);
	await touch(menu.getByRole('menuitem', { name: 'くわしく見る' }));
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
	await expect(reaction).toHaveAttribute('aria-pressed', 'false');
	expect(calls.some((call) => /putRecord|createRecord|deleteRecord/.test(call))).toBe(false);
	await context.close();
});
