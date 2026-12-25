import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

// ふりかえりの「よく使った絵文字」から、本文の絵文字と同じ解説（EMOJI-09）と詳細（EMOJI-16）へ進む（SEASON-13）。
test.use({ locale: 'ja-JP' });

const NEKO = 'at://did:plc:emoji-maker/blue.moji.collection.item/neko';
const NEKO_JA = 'ねこが好きな気持ちを伝えたいときに使う絵文字だよ。';
const NEKO_EN = '"Neko" means "cat." Use it when you want to share your love for cats.';
const NEKO_LONG_JA = 'ねこが好きな気持ちを伝えたいときに使う絵文字だよ。わたしもねこ大好き！';
const SHARED_DID = 'did:plc:wrapped-shared';

const nekoView = {
	uri: NEKO,
	cid: 'bafy-neko',
	did: 'did:plc:emoji-maker',
	name: ':neko:',
	url: '/api/emoji-asset/did:plc:emoji-maker/neko/bafy-neko',
	mediaType: 'image/png',
};

async function mock(page: Page, { locale = 'ja' } = {}) {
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
			long: { ja: NEKO_LONG_JA, en: NEKO_EN },
		};
		if (method === 'com.suibari.nagi.getEmoji') return route.fulfill({ json: { emoji: nekoView } });
		if (method === 'com.suibari.nagi.getEmojiExplanations') {
			const uris = url.searchParams.getAll('uris');
			return route.fulfill({
				json: {
					explanations: uris.filter((uri) => uri === NEKO).map((uri) => ({ uri, ...explanation })),
				},
			});
		}
		if (method === 'com.suibari.nagi.getEmojiCard')
			return route.fulfill({
				json: {
					emoji: nekoView,
					author: {
						did: 'did:plc:emoji-maker',
						handle: 'maker.nagi.example',
						displayName: 'えもじ職人',
					},
					explanation,
					similar: [],
				},
			});
		if (method === 'com.suibari.nagi.getEmojiComments')
			return route.fulfill({ json: { items: [] } });
		if (method === 'com.suibari.nagi.getWrapped')
			return route.fulfill({
				json: {
					year: 2026,
					actor: { did: SHARED_DID, handle: 'shared.test', displayName: 'シェアさん' },
					status: 'ready',
					shared: true,
					emojis: [
						{ emoji: '🎉', weight: 3 },
						{ emoji: ':neko:', emojiUri: NEKO, weight: 3 },
					],
					review: '1年おつかれさま！',
					reviewLang: 'ja',
				},
			});
		return route.fulfill({ json: {} });
	});
	return { calls };
}

const cloud = (page: Page) => page.locator('ul.cloud.emojis');
const nekoTarget = (page: Page) =>
	cloud(page)
		.locator('.tip-target')
		.filter({ has: page.locator('img[alt="neko"]') });
const tooltip = (page: Page) => page.getByRole('tooltip');
const detailsButton = (page: Page) => page.getByRole('button', { name: ':neko: をくわしく見る' });
const cardDialog = (page: Page) => page.locator('dialog.emoji-card-dialog');
const writes = (calls: string[]) =>
	calls.filter((call) => /putRecord|createRecord|deleteRecord/.test(call));

test('本人の画面でカスタム絵文字にホバーすると、回数を添えた解説から詳細を開ける', async ({
	page,
}) => {
	const { calls } = await mock(page);
	await page.goto('/dev/wrapped');
	const target = nekoTarget(page);
	await expect(target).toHaveAttribute('aria-label', ':neko: 24回');
	await target.hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	// 解説の中に回数を出し、回数の吹き出しは重ねない。
	await expect(page.locator('.emoji-explanation-note')).toHaveText('24回');
	await expect(target).toHaveAttribute('aria-describedby', 'emoji-explanation-popover');
	const after = await target.evaluate((node) => getComputedStyle(node, '::after').display);
	expect(after).toBe('none');
	const button = detailsButton(page);
	const box = await button.boundingBox();
	if (!box) throw new Error('details button is not visible');
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
	await button.click();
	const dialog = cardDialog(page);
	await expect(dialog.getByRole('heading', { name: ':neko:' })).toBeVisible();
	await expect(dialog).toContainText(NEKO_LONG_JA);
	await expect(page).toHaveURL(/\/dev\/wrapped$/);
	await dialog.getByRole('button', { name: '閉じる' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(target).toBeFocused();
	expect(writes(calls)).toEqual([]);
});

test('解説が出ていない間は、回数の吹き出しをこれまでどおり出す', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/wrapped');
	const target = nekoTarget(page);
	await target.focus();
	await page.mouse.move(0, 0);
	// プログラムからのフォーカスは :focus-visible にならないので、解説は出ず回数だけが出る。
	await expect(tooltip(page)).toHaveCount(0);
	const tip = await target.evaluate((node) => getComputedStyle(node, '::after').content);
	expect(tip).toBe('"24回"');
});

test('Unicode絵文字には解説を付けず、回数の吹き出しだけを出す', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/wrapped');
	const party = cloud(page).getByRole('button', { name: '🎉 50回' });
	await party.hover();
	await page.waitForTimeout(500);
	await expect(tooltip(page)).toHaveCount(0);
	const tip = await party.evaluate((node) => getComputedStyle(node, '::after').content);
	expect(tip).toBe('"50回"');
});

test('キーボードでカスタム絵文字へ移ると解説が出て、Tab で「くわしく見る」へ進める', async ({
	page,
}) => {
	await mock(page);
	await page.goto('/dev/wrapped');
	const party = cloud(page).getByRole('button', { name: '🎉 50回' });
	await party.focus();
	// 🙏 → :neko: の順に並ぶ。
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await expect(nekoTarget(page)).toBeFocused();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await page.keyboard.press('Tab');
	await expect(detailsButton(page)).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
});

test('英語表示では解説・入口・回数を英語で出す', async ({ page }) => {
	await mock(page, { locale: 'en' });
	await page.goto('/dev/wrapped');
	await nekoTarget(page).hover();
	await expect(tooltip(page)).toContainText('Emoji guide');
	await expect(tooltip(page)).toContainText(NEKO_EN);
	await expect(page.locator('.emoji-explanation-note')).toHaveText('24×');
	await expect(page.getByRole('button', { name: /See details/ })).toBeVisible();
});

test('プレビューでも同じく解説から詳細を開ける', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/wrapped?preview=1');
	await nekoTarget(page).hover();
	await expect(page.locator('.emoji-explanation-note')).toHaveText('24回');
	await detailsButton(page).click();
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
});

test('ゲストが共有されたふりかえりを見ても、回数なしの解説から詳細を開ける', async ({ page }) => {
	const { calls } = await mock(page);
	await page.goto(`/wrapped/${SHARED_DID}/2026`);
	const target = nekoTarget(page);
	await expect(target).toHaveAttribute('tabindex', '0');
	await target.hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await expect(page.locator('.emoji-explanation-note')).toHaveCount(0);
	await expect(page.getByText(/\d+回/)).toHaveCount(0);
	// 回数の吹き出しの枠も出さない。
	const after = await target.evaluate((node) => getComputedStyle(node, '::after').content);
	expect(after).toBe('none');
	await detailsButton(page).click();
	const dialog = cardDialog(page);
	await expect(dialog).toContainText(NEKO_LONG_JA);
	await expect(page).toHaveURL(new RegExp(`/wrapped/${SHARED_DID}/2026$`));
	expect(writes(calls)).toEqual([]);
});

async function touchContext(browser: Browser) {
	const context = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 800 },
		locale: 'ja-JP',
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

test('タッチではカスタム絵文字の単タップで解説を出し、詳細を開ける', async ({ browser }) => {
	const { context, page, touch } = await touchContext(browser);
	const { calls } = await mock(page);
	await page.goto('/dev/wrapped');
	const target = nekoTarget(page);
	await target.scrollIntoViewIfNeeded();
	await touch(target);
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await expect(page.locator('.emoji-explanation-note')).toHaveText('24回');
	await touch(detailsButton(page));
	await expect(cardDialog(page)).toContainText(NEKO_LONG_JA);
	expect(writes(calls)).toEqual([]);
	await context.close();
});
