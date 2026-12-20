import { expect, test, type Page } from '@playwright/test';

const NEKO = 'at://did:plc:emoji-maker/blue.moji.collection.item/neko';
const PLAIN = 'at://did:plc:emoji-maker/blue.moji.collection.item/plain';
/** ホバー・長押しに出す短い版。 */
const NEKO_JA = 'ねこが好きな気持ちを伝えたいときに使う絵文字だよ。';
const NEKO_EN = '"Neko" means "cat." Use it when you want to share your love for cats.';
/** えもじずかんに出す長い版。ホバーには出さない。 */
const NEKO_LONG_JA = 'ねこが好きな気持ちを伝えたいときに使う絵文字だよ。わたしもねこ大好き！';
const NEKO_LONG_EN =
	'"Neko" means "cat." Use it when you want to share your love for cats. I love cats too!';

async function mock(page: Page, locale = 'ja') {
	const explanationRequests: string[][] = [];
	const calls: string[] = [];
	await page.addInitScript(
		({ locale, neko }) => {
			localStorage.setItem('nagi-locale', locale);
			// クイックパレットのお気に入りに、解説のある絵文字を入れておく。
			localStorage.setItem(
				'nagi:emoji-favorites:v1',
				JSON.stringify([
					{
						kind: 'custom',
						emoji: {
							uri: neko,
							cid: 'bafy-neko',
							did: 'did:plc:emoji-maker',
							name: ':neko:',
							url: '/api/emoji-asset/did:plc:emoji-maker/neko/bafy-neko',
							mediaType: 'image/png',
						},
					},
				]),
			);
		},
		{ locale, neko: NEKO },
	);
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
		if (method === 'com.suibari.nagi.getEmojiExplanations') {
			const uris = url.searchParams.getAll('uris');
			explanationRequests.push(uris);
			return route.fulfill({
				json: {
					explanations: uris
						.filter((uri) => uri === NEKO)
						.map((uri) => ({
							uri,
							short: { ja: NEKO_JA, en: NEKO_EN },
							long: { ja: NEKO_LONG_JA, en: NEKO_LONG_EN },
						})),
				},
			});
		}
		return route.fulfill({ json: method.endsWith('setMute') ? { muted: true } : {} });
	});
	return { explanationRequests, calls };
}

const post = (page: Page) => page.getByTestId('post');
const bodyEmoji = (page: Page, name: string) =>
	post(page)
		.locator('.inline-bluemoji-trigger')
		.filter({ has: page.locator(`img[alt="${name}"]`) });
const tooltip = (page: Page) => page.getByRole('tooltip');

test('PCで本文の絵文字にホバーすると、名前と解説を出し、離すと閉じる（EMOJI-09）', async ({
	page,
}) => {
	const { explanationRequests } = await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await bodyEmoji(page, 'neko').hover();
	await expect(tooltip(page)).toContainText(':neko:');
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await expect(tooltip(page)).not.toContainText('わたしもねこ大好き');
	await expect(bodyEmoji(page, 'neko')).toHaveAttribute(
		'aria-describedby',
		'emoji-explanation-popover',
	);
	// ブラウザのツールチップと二重にしない。
	await expect(bodyEmoji(page, 'neko').locator('[title]')).toHaveCount(0);
	await page.mouse.move(0, 0);
	await expect(tooltip(page)).toHaveCount(0);
	expect(explanationRequests).toEqual([[NEKO]]);
});

test('解説の無い絵文字は名前だけを出し、「準備中」などは出さない', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await bodyEmoji(page, 'plain').hover();
	await expect(tooltip(page)).toHaveText(':plain:');
	await expect(page.getByText(/準備中|生成中|Coming soon/)).toHaveCount(0);
});

test('リアクションにホバーしても解説を出し、一度引いた解説は問い合わせ直さない', async ({
	page,
}) => {
	const { explanationRequests } = await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	const reaction = post(page).getByRole('button', { name: /neko/ });
	await reaction.hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await page.keyboard.press('Escape');
	await expect(tooltip(page)).toHaveCount(0);
	await bodyEmoji(page, 'neko').hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await reaction.hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
	expect(explanationRequests.flat().filter((uri) => uri === NEKO)).toHaveLength(1);
	// Unicode 絵文字には出さない。
	await post(page).getByRole('button', { name: /🎉/ }).hover();
	await page.waitForTimeout(400);
	await expect(tooltip(page)).toHaveCount(0);
});

test('キーボードで本文の絵文字に移ると解説を出す', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await bodyEmoji(page, 'neko').focus();
	// focus() ではキーボード由来にならないので、Tab で入り直す。
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Tab');
	await expect(tooltip(page)).toContainText(NEKO_JA);
});

test('英語表示では英語の解説を出す', async ({ page }) => {
	await mock(page, 'en');
	await page.goto('/dev/e2e/emoji-explanations');
	await bodyEmoji(page, 'neko').hover();
	await expect(tooltip(page)).toContainText(NEKO_EN);
	await expect(tooltip(page)).not.toContainText(NEKO_JA);
});

test('絵文字を選ぶUI（クイックパレット）には解説を出さず、問い合わせもしない', async ({ page }) => {
	const { explanationRequests } = await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await post(page).getByRole('button', { name: 'リアクションする' }).first().click();
	const palette = page.locator('.reaction-quick-picker');
	const favorite = palette.locator('img[alt="neko"]').first();
	await expect(favorite).toBeVisible();
	await favorite.hover();
	await page.waitForTimeout(500);
	await expect(tooltip(page)).toHaveCount(0);
	expect(explanationRequests).toEqual([]);
});

test('タッチでリアクションを長押しすると、メニューの先頭に解説を出し、付け外ししない', async ({
	browser,
}) => {
	const context = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 800 },
	});
	const page = await context.newPage();
	const { calls } = await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	const box = await post(page).getByRole('button', { name: /neko/ }).boundingBox();
	if (!box) throw new Error('reaction button is not visible');
	const cdp = await context.newCDPSession(page);
	const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
	await page.waitForTimeout(700);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	const menu = page.getByRole('menu');
	await expect(menu).toBeVisible();
	await expect(menu).toContainText(NEKO_JA);
	await expect(menu.getByRole('menuitem').first()).toHaveText('お気に入りから外す');
	expect(calls.some((call) => /putRecord|createRecord|deleteRecord/.test(call))).toBe(false);
	await context.close();
});

test('タッチで本文の絵文字を長押しすると、解説を出す', async ({ browser }) => {
	const context = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 800 },
	});
	const page = await context.newPage();
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	const box = await bodyEmoji(page, 'neko').boundingBox();
	if (!box) throw new Error('body emoji is not visible');
	const cdp = await context.newCDPSession(page);
	const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
	await page.waitForTimeout(700);
	await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await expect(page).toHaveURL(/\/dev\/e2e\/emoji-explanations$/);
	await context.close();
});

test('ミュートした絵文字は、本文では :名前: の文字にし、解説を出さない（EMOJI-07）', async ({
	page,
}) => {
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await expect(bodyEmoji(page, 'neko')).toBeVisible();
	await post(page).getByRole('button', { name: /neko/ }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: '絵文字ミュート' }).click();
	// リアクションからは名前も含めて消え（既存の挙動）、本文では文字になる。
	await expect(post(page).getByRole('button', { name: /neko/ })).toHaveCount(0);
	await expect(bodyEmoji(page, 'neko')).toHaveCount(0);
	await expect(post(page).locator('img[alt="neko"]')).toHaveCount(0);
	const body = post(page).getByText('きょうも :neko: だよ', { exact: false });
	await expect(body).toBeVisible();
	await body.hover();
	await page.waitForTimeout(400);
	await expect(tooltip(page)).toHaveCount(0);
	// ほかの絵文字は画像のまま。
	await expect(bodyEmoji(page, 'plain')).toBeVisible();
});
