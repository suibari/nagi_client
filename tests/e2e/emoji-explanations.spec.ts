import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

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
	const reports: unknown[] = [];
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
		if (method === 'com.suibari.nagi.reportEmojiExplanation')
			reports.push(JSON.parse(route.request().postData() ?? 'null'));
		return route.fulfill({ json: method.endsWith('setMute') ? { muted: true } : {} });
	});
	return { explanationRequests, calls, reports };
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
	// 見出しは「えもじずかん」、その絵文字の画像を添える。
	await expect(tooltip(page).locator('.emoji-explanation-title')).toHaveText('えもじずかん');
	await expect(tooltip(page).locator('img[alt="neko"]')).toBeVisible();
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
	await expect(tooltip(page).locator('.emoji-explanation-name')).toHaveText(':plain:');
	await expect(tooltip(page).locator('img[alt="plain"]')).toBeVisible();
	await expect(tooltip(page).locator('.emoji-explanation-text')).toHaveCount(0);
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
	await expect(tooltip(page).locator('.emoji-explanation-title')).toHaveText('Emoji guide');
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
	await expect(menu).toContainText('えもじずかん');
	await expect(menu.locator('img[alt="neko"]')).toBeVisible();
	await expect(menu.getByRole('menuitem').first()).toHaveText('くわしく見る');
	expect(calls.some((call) => /putRecord|createRecord|deleteRecord/.test(call))).toBe(false);
	await context.close();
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

test('タッチで本文の絵文字を単タップすると解説を出し、もう一度タップで閉じ、投稿は開かない', async ({
	browser,
}) => {
	const { context, page, touch } = await touchContext(browser);
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await touch(bodyEmoji(page, 'neko'));
	await expect(tooltip(page)).toContainText(NEKO_JA);
	await expect(tooltip(page)).toContainText('えもじずかん');
	await expect(page).toHaveURL(/\/dev\/e2e\/emoji-explanations$/);
	await touch(bodyEmoji(page, 'neko'));
	await expect(tooltip(page)).toHaveCount(0);
	// 別の場所をタップしても閉じる。
	await touch(bodyEmoji(page, 'neko'));
	await expect(tooltip(page)).toBeVisible();
	await touch(page.locator('h1, body').first());
	await expect(tooltip(page)).toHaveCount(0);
	await context.close();
});

test('タッチの長押しと、文字を選んでいる間のタップでは、本文の絵文字の解説を出さない', async ({
	browser,
}) => {
	const { context, page, touch } = await touchContext(browser);
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	// 長押しはブラウザの文字選択などに任せる。
	await touch(bodyEmoji(page, 'neko'), 700);
	await page.waitForTimeout(400);
	await expect(tooltip(page)).toHaveCount(0);
	// 本文の文字を選んでいる間のタップは、選択を外すためのものとして扱う。
	await page.evaluate(() => {
		const text = [...document.querySelectorAll('[data-testid="post"] *')]
			.flatMap((el) => [...el.childNodes])
			.find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.includes('きょうも'));
		if (!text) throw new Error('body text not found');
		const range = document.createRange();
		range.setStart(text, 0);
		range.setEnd(text, 3);
		document.getSelection()?.removeAllRanges();
		document.getSelection()?.addRange(range);
	});
	await touch(bodyEmoji(page, 'neko'));
	await page.waitForTimeout(400);
	await expect(tooltip(page)).toHaveCount(0);
	// 本文の絵文字は文字選択から外さない（選択の妨げにしない）。
	expect(await bodyEmoji(page, 'neko').evaluate((el) => getComputedStyle(el).userSelect)).not.toBe(
		'none',
	);
	await context.close();
});

test('タッチでリアクションを単タップすると付け外しし、解説は出さない', async ({ browser }) => {
	const { context, page, touch } = await touchContext(browser);
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	const reaction = post(page).getByRole('button', { name: /neko/ });
	await expect(reaction).toHaveAttribute('aria-pressed', 'false');
	// 付け外しは先に表示へ反映する。この確認用ページでは送信できず元に戻るので、変化を記録して確かめる。
	await reaction.evaluate((el) => {
		const w = window as unknown as { pressedSeen?: boolean };
		new MutationObserver(() => {
			if (el.getAttribute('aria-pressed') === 'true') w.pressedSeen = true;
		}).observe(el, { attributes: true });
	});
	await touch(reaction);
	await expect
		.poll(() => page.evaluate(() => (window as unknown as { pressedSeen?: boolean }).pressedSeen))
		.toBe(true);
	await expect(tooltip(page)).toHaveCount(0);
	await expect(page.getByRole('menu')).toHaveCount(0);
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

test('リアクションのメニューから解説を報告でき、解説はそのまま出る（EMOJI-12）', async ({
	page,
}) => {
	const { reports } = await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	const reaction = post(page).getByRole('button', { name: /neko/ });
	await reaction.click({ button: 'right' });
	await expect(page.getByRole('menu')).toContainText(NEKO_JA);
	await page.getByRole('menuitem', { name: '解説を報告' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toHaveAccessibleName('この絵文字の解説を報告');
	await expect(dialog.getByRole('radio')).toHaveCount(3);
	const submit = dialog.getByRole('button', { name: '報告する' });
	await expect(submit).toBeDisabled();
	await dialog.getByRole('radio', { name: '元ネタが違う' }).check();
	await submit.click();
	await expect(dialog).toContainText('報告を受け付けました');
	// 正しい元ネタを書かなければ、hint は送らない。
	expect(reports).toEqual([{ emoji: NEKO, reason: 'wrongOrigin' }]);
	await dialog.getByRole('button', { name: '閉じる' }).click();
	// 報告しても解説は出たまま。
	await bodyEmoji(page, 'neko').hover();
	await expect(tooltip(page)).toContainText(NEKO_JA);
});

async function openReport(page: Page, reaction = /neko/, item = '解説を報告') {
	await page.goto('/dev/e2e/emoji-explanations');
	await post(page).getByRole('button', { name: reaction }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: item }).click();
	return page.getByRole('dialog');
}

test('報告に正しい元ネタを添えられる。前後の空白は除き、500文字までにする（EMOJI-12）', async ({
	page,
}) => {
	const { reports } = await mock(page);
	const dialog = await openReport(page);
	const hint = dialog.getByRole('textbox', { name: '正しい元ネタ（任意）' });
	await expect(hint).toHaveAccessibleDescription(
		/運営が確認のうえ.*Web検索に使うことがあるため、個人情報は書かないでください/,
	);
	// 記入は検索に使うことがあるので、運営にだけ届くとは書かない。
	await expect(dialog).not.toContainText('運営にだけ');
	await expect(hint).toHaveAttribute('maxlength', '500');
	// 記入だけでは送れない。理由はどれを選んでも記入できる。
	await hint.fill('  アニメ「ねこ」の主題歌\n「ねこのうた」です \n');
	await expect(dialog.getByRole('button', { name: '報告する' })).toBeDisabled();
	await dialog.getByRole('radio', { name: 'その他' }).check();
	await dialog.getByRole('button', { name: '報告する' }).click();
	await expect(dialog).toContainText('報告を受け付けました');
	expect(reports).toEqual([
		{ emoji: NEKO, reason: 'other', hint: 'アニメ「ねこ」の主題歌\n「ねこのうた」です' },
	]);
});

test('正しい元ネタが空白だけなら送らない（EMOJI-12）', async ({ page }) => {
	const { reports } = await mock(page);
	const dialog = await openReport(page);
	await dialog.getByRole('radio', { name: '元ネタが違う' }).check();
	await dialog.getByRole('textbox').fill(' 　\n ');
	await dialog.getByRole('button', { name: '報告する' }).click();
	await expect(dialog).toContainText('報告を受け付けました');
	expect(reports).toEqual([{ emoji: NEKO, reason: 'wrongOrigin' }]);
});

test('送れなかったときは、書いた元ネタを残す（EMOJI-12）', async ({ page }) => {
	await mock(page);
	await page.route('**/xrpc/com.suibari.nagi.reportEmojiExplanation', (route) =>
		route.fulfill({ status: 500, json: { error: 'InternalServerError' } }),
	);
	const dialog = await openReport(page);
	await dialog.getByRole('radio', { name: '元ネタが違う' }).check();
	await dialog.getByRole('textbox').fill('ねこのうた');
	await dialog.getByRole('button', { name: '報告する' }).click();
	await expect(dialog.getByRole('alert')).toBeVisible();
	await expect(dialog.getByRole('textbox')).toHaveValue('ねこのうた');
});

test('記入中の変換の取り消しや、外側で終わる文字選択では報告を閉じない', async ({ page }) => {
	await mock(page);
	const dialog = await openReport(page);
	const hint = dialog.getByRole('textbox');
	await hint.fill('ねこのうた');
	await hint.dispatchEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true });
	await expect(hint).toHaveValue('ねこのうた');
	const box = await hint.boundingBox();
	if (!box) throw new Error('hint is not visible');
	await page.mouse.move(box.x + 40, box.y + 20);
	await page.mouse.down();
	await page.mouse.move(5, 5);
	await page.mouse.up();
	await expect(hint).toHaveValue('ねこのうた');
	// 外側を押せば閉じる。
	await page.mouse.click(5, 5);
	await expect(dialog).toHaveCount(0);
});

test('英語表示でも正しい元ネタの欄を出す（EMOJI-12）', async ({ page }) => {
	await mock(page, 'en');
	const dialog = await openReport(page, /neko/, 'Report explanation');
	const hint = dialog.getByRole('textbox', { name: 'Correct origin (optional)' });
	await expect(hint).toHaveAccessibleDescription(/web search.*leave out personal information/);
	await expect(dialog).not.toContainText('Only the Nagi team');
});

test('解説の無い絵文字のメニューには「解説を報告」を出さない', async ({ page }) => {
	await mock(page);
	await page.goto('/dev/e2e/emoji-explanations');
	await post(page).getByRole('button', { name: /🎉/ }).click({ button: 'right' });
	await expect(page.getByRole('menu')).toBeVisible();
	await expect(page.getByRole('menuitem', { name: '解説を報告' })).toHaveCount(0);
});

// ---- `:` 候補の下端の意味（EMOJI-14） ----

const SUGGEST_MAKER = 'did:plc:emoji-maker';
const suggestEmoji = (name: string) => ({
	uri: `at://${SUGGEST_MAKER}/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: SUGGEST_MAKER,
	name: `:${name}:`,
	url: `/api/emoji-asset/${SUGGEST_MAKER}/${name}/bafy-${name}`,
	mediaType: 'image/png',
});
const SUGGEST_NEKO = suggestEmoji('neko');
const SUGGEST_NEMUI = suggestEmoji('nemui');
/** 英語の解説だけが無い絵文字。 */
const SUGGEST_NEJI = suggestEmoji('neji');
const NEJI_JA = 'ねじを巻くように、気合を入れ直したいときに使う絵文字だよ。';
const SUGGEST_ACTORS = [
	{ did: 'did:plc:alice', handle: 'alice.test', displayName: 'アリス' },
	{ did: 'did:plc:alina', handle: 'alina.test', displayName: 'アリナ' },
];

async function mockSuggest(
	page: Page,
	{
		locale = 'ja',
		explanations = 'ok',
		emojis = [SUGGEST_NEKO, SUGGEST_NEMUI, SUGGEST_NEJI],
		delayMs = 0,
		unicode = [],
	}: {
		locale?: string;
		explanations?: 'ok' | 'fail';
		emojis?: ReturnType<typeof suggestEmoji>[];
		delayMs?: number;
		unicode?: { emoji: string; labelJa: string; labelEn: string }[];
	} = {},
) {
	const explanationRequests: string[][] = [];
	await page.addInitScript((locale) => localStorage.setItem('nagi-locale', locale), locale);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#8ce"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.searchEmojis')
			return route.fulfill({ json: { emojis, unicode } });
		if (method === 'com.suibari.nagi.searchActors')
			return route.fulfill({ json: { actors: SUGGEST_ACTORS } });
		if (method === 'com.suibari.nagi.getEmojiExplanations') {
			const uris = url.searchParams.getAll('uris');
			explanationRequests.push(uris);
			if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
			if (explanations === 'fail') return route.fulfill({ status: 500, json: { error: 'x' } });
			return route.fulfill({
				json: {
					explanations: uris.flatMap((uri) =>
						uri === SUGGEST_NEKO.uri
							? [{ uri, short: { ja: NEKO_JA, en: NEKO_EN }, long: { ja: NEKO_JA, en: NEKO_EN } }]
							: uri === SUGGEST_NEJI.uri
								? [{ uri, short: { ja: NEJI_JA, en: '' }, long: { ja: NEJI_JA, en: '' } }]
								: [],
					),
				},
			});
		}
		return route.fulfill({
			json: { items: [], folders: [], uris: [], records: [], drafts: [], emojis: [] },
		});
	});
	return { explanationRequests };
}

async function openSuggest(page: Page, query = ':ne', beforeType?: () => Promise<void>) {
	await page.goto('/dev/e2e/post-edit');
	const fixture = page.getByTestId('post-edit-fixture');
	await fixture.getByRole('button', { name: /その他の投稿操作|More post actions/ }).click();
	await fixture.getByRole('menuitem', { name: /^(編集|Edit)$/ }).click();
	const input = fixture.locator('.inline-edit').locator('.cm-content, textarea.composer-input');
	await input.fill('');
	await beforeType?.();
	await input.pressSequentially(query);
	await expect(suggestOptions(page).first()).toBeVisible();
	return input;
}

const suggestPortal = (page: Page) => page.locator('.mention-suggestions-portal');
const suggestOptions = (page: Page) => suggestPortal(page).getByRole('option');
const suggestOption = (page: Page, name: string) =>
	suggestOptions(page).filter({ hasText: `:${name}:` });
const meaning = (page: Page) => page.getByTestId('emoji-suggestion-meaning');
const meaningHeight = async (page: Page) =>
	(await meaning(page).boundingBox())?.height ?? Number.NaN;

test('`:` 候補の下端に、選ばれている絵文字の名前と意味を出し、矢印キーで追随する（EMOJI-14）', async ({
	page,
}) => {
	const { explanationRequests } = await mockSuggest(page);
	await openSuggest(page);
	await expect(meaning(page)).toContainText(':neko:');
	await expect(meaning(page)).toContainText(NEKO_JA);
	await expect(meaning(page)).toHaveAttribute('aria-live', 'polite');
	const withMeaning = await meaningHeight(page);
	await page.keyboard.press('ArrowDown');
	await expect(suggestOption(page, 'nemui')).toHaveAttribute('aria-selected', 'true');
	await expect(meaning(page)).toHaveText(':nemui:');
	// 解説が無くても高さを変えない。
	expect(await meaningHeight(page)).toBe(withMeaning);
	await page.keyboard.press('ArrowUp');
	await expect(meaning(page)).toContainText(NEKO_JA);
	// 一度引いた解説は問い直さない。NSID などは出さない。
	expect(explanationRequests.flat().filter((uri) => uri === SUGGEST_NEKO.uri)).toHaveLength(1);
	await expect(suggestPortal(page)).not.toContainText(/com\.suibari|blue\.moji|at:\/\//);
	// Enter は今までどおり選ばれている候補を入れる。
	await page.keyboard.press('Enter');
	await expect(suggestPortal(page)).toHaveCount(0);
	await expect(page.locator('.inline-edit')).toContainText(':neko:');
});

test('`:` 候補にマウスを乗せると選択が動き、下端が追随し、Enterでその行を入れる（EMOJI-14）', async ({
	page,
}) => {
	await mockSuggest(page);
	await openSuggest(page);
	await suggestOption(page, 'nemui').hover();
	await expect(suggestOption(page, 'nemui')).toHaveAttribute('aria-selected', 'true');
	await expect(suggestOption(page, 'neko')).toHaveAttribute('aria-selected', 'false');
	await expect(meaning(page)).toHaveText(':nemui:');
	await suggestOption(page, 'neko').hover();
	await expect(meaning(page)).toContainText(NEKO_JA);
	await suggestOption(page, 'nemui').hover();
	await page.keyboard.press('Enter');
	await expect(page.locator('.inline-edit')).toContainText(':nemui:');
	await expect(page.locator('.inline-edit')).not.toContainText(':neko:');
});

test('英語表示では英語の意味を出し、英語の解説が無ければ名前だけにする（EMOJI-14）', async ({
	page,
}) => {
	await mockSuggest(page, { locale: 'en' });
	await openSuggest(page);
	await expect(meaning(page)).toContainText(NEKO_EN);
	await expect(meaning(page)).not.toContainText(NEKO_JA);
	await suggestOption(page, 'neji').hover();
	await expect(meaning(page)).toHaveText(':neji:');
});

test('取得中と取得の失敗では、同じ高さのまま名前だけを出す（EMOJI-14）', async ({ page }) => {
	await mockSuggest(page, { explanations: 'fail', delayMs: 600 });
	await openSuggest(page);
	await expect(meaning(page)).toHaveAttribute('aria-busy', 'true');
	await expect(meaning(page)).toHaveText(':neko:');
	const loading = await meaningHeight(page);
	await expect(meaning(page)).toHaveAttribute('aria-busy', 'false');
	await expect(meaning(page)).toHaveText(':neko:');
	expect(await meaningHeight(page)).toBe(loading);
	expect(loading).toBeGreaterThan(40);
});

test('Unicode 絵文字が選ばれているときは下端を出さず、Escで候補を閉じる（EMOJI-14）', async ({
	page,
}) => {
	const { explanationRequests } = await mockSuggest(page, {
		emojis: [SUGGEST_NEKO],
		unicode: [{ emoji: '🐱', labelJa: 'ねこ', labelEn: 'cat' }],
	});
	await openSuggest(page, ':cat');
	const unicode = suggestOptions(page)
		.filter({ hasNot: page.locator('img') })
		.first();
	await expect(unicode).toBeVisible();
	await unicode.hover();
	await expect(unicode).toHaveAttribute('aria-selected', 'true');
	await expect(meaning(page)).toBeHidden();
	expect(explanationRequests.flat().every((uri) => uri === SUGGEST_NEKO.uri)).toBe(true);
	await page.keyboard.press('Escape');
	await expect(suggestPortal(page)).toHaveCount(0);
});

test('候補が多いときはホイールで一覧をスクロールでき、ホバーで勝手に戻らない（EMOJI-14）', async ({
	page,
}) => {
	const many = Array.from({ length: 14 }, (_, index) => suggestEmoji(`ne${index}`));
	await mockSuggest(page, { emojis: many });
	await openSuggest(page);
	const list = suggestPortal(page).getByRole('listbox');
	await list.hover();
	await page.mouse.wheel(0, 400);
	await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
	const scrolled = await list.evaluate((el) => el.scrollTop);
	await page.mouse.move(10, 10);
	await list.hover({ position: { x: 40, y: 10 } });
	await page.waitForTimeout(300);
	expect(await list.evaluate((el) => el.scrollTop)).toBe(scrolled);
	await expect(meaning(page)).toBeVisible();
});

test('@メンションの候補はホバーで選択を動かさず、下端も出さない（EMOJI-14）', async ({ page }) => {
	await mockSuggest(page);
	await openSuggest(page, '@ali');
	const options = suggestOptions(page);
	await expect(options).toHaveCount(2);
	await options.nth(1).hover();
	await page.waitForTimeout(200);
	await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
	await expect(options.nth(1)).toHaveAttribute('aria-selected', 'false');
	await expect(meaning(page)).toHaveCount(0);
});

test('タッチでは最初の候補の意味を出し、タップですぐに確定する（EMOJI-14）', async ({
	browser,
}) => {
	const context = await browser.newContext({
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 800 },
	});
	const page = await context.newPage();
	await mockSuggest(page);
	await openSuggest(page);
	await expect(meaning(page)).toContainText(NEKO_JA);
	await suggestOption(page, 'nemui').tap();
	await expect(suggestPortal(page)).toHaveCount(0);
	await expect(page.locator('.inline-edit')).toContainText(':nemui:');
	await context.close();
});

test('止まったカーソルの上に `:` 候補が出ても、最初の候補を選んだままにする（EMOJI-14）', async ({
	page,
}) => {
	await mockSuggest(page);
	await openSuggest(page, ':ne', async () => {
		// 候補の2行目あたりにカーソルを置いたまま打つ。
		const box = await page.locator('.inline-edit').boundingBox();
		if (!box) throw new Error('editor is not visible');
		await page.mouse.move(box.x + 120, box.y + 160);
	});
	await page.waitForTimeout(300);
	await expect(suggestOption(page, 'neko')).toHaveAttribute('aria-selected', 'true');
	await expect(meaning(page)).toContainText(NEKO_JA);
	await page.keyboard.press('Enter');
	await expect(page.locator('.inline-edit')).toContainText(':neko:');
});

// ---- 日本語の直後の `:` 候補（EMOJI-22） ----

test('日本語の直後に `:名前` と打つと候補が出て、Enterで入り、Escで閉じる（EMOJI-22）', async ({
	page,
}) => {
	await mockSuggest(page);
	const input = await openSuggest(page, 'やったー:ne');
	await expect(suggestOption(page, 'neko')).toHaveAttribute('aria-selected', 'true');
	await page.keyboard.press('Enter');
	await expect(suggestPortal(page)).toHaveCount(0);
	await expect(page.locator('.inline-edit')).toContainText('やったー:neko:');

	await input.pressSequentially('ね:ne');
	await expect(suggestOptions(page).first()).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(suggestPortal(page)).toHaveCount(0);
	await expect(page.locator('.inline-edit')).toContainText('やったー:neko:ね:ne');
});

test('日本語の直後に日本語の検索語を打っても候補が出る（EMOJI-22）', async ({ page }) => {
	await mockSuggest(page);
	const queries: string[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname.endsWith('/com.suibari.nagi.searchEmojis'))
			queries.push(url.searchParams.get('q') ?? '');
	});
	await openSuggest(page, '楽しかった:楽しい');
	expect(queries).toContain('楽しい');
	await page.keyboard.press('Enter');
	await expect(page.locator('.inline-edit')).toContainText('楽しかった:neko:');
});

test('確定した `:neko:` の直後に続けて `:ne` と打っても候補が出る（EMOJI-22）', async ({
	page,
}) => {
	await mockSuggest(page);
	const input = await openSuggest(page, ':ne');
	await page.keyboard.press('Enter');
	await expect(suggestPortal(page)).toHaveCount(0);
	await input.pressSequentially(':ne');
	await expect(suggestOption(page, 'neko')).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page.locator('.inline-edit')).toContainText(':neko::neko:');
});
