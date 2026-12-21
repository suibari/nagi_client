import { expect, test, type Page } from '@playwright/test';

const emoji = (name: string) => ({
	uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: 'did:plc:emoji-maker',
	name: `:${name}:`,
	url: `/api/emoji-asset/did:plc:emoji-maker/${name}/bafy-${name}`,
	mediaType: 'image/png',
});
const explained = (name: string) => ({
	emoji: emoji(name),
	explanation: {
		short: { ja: `${name}の短い解説`, en: `"${name}" in short.` },
		long: { ja: `${name}の解説だよ`, en: `"${name}" explained in English.` },
	},
});

/** 新着9個（解説なしを1つ含む）と、よく使われている40個（使われた順。ミュートした絵文字を1つ含む）。 */
const RECENT = [
	...Array.from({ length: 8 }, (_, i) => explained(`new${i}`)),
	{ emoji: emoji('newplain') },
];
const POPULAR = [
	...Array.from({ length: 35 }, (_, i) => explained(`guide${i}`)),
	...Array.from({ length: 5 }, (_, i) => ({ emoji: emoji(`plain${i}`) })),
];

async function mock(page: Page, { locale = 'ja', fail = false } = {}) {
	const guideRequests: string[] = [];
	const reports: unknown[] = [];
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			status: 200,
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#8ce"/></svg>',
		}),
	);
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		if (method === 'com.suibari.nagi.getEmojiGuide') {
			guideRequests.push(url.search);
			if (fail) return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
			return route.fulfill({ json: { recent: RECENT, popular: POPULAR } });
		}
		if (method === 'com.suibari.nagi.reportEmojiExplanation') {
			reports.push(JSON.parse(route.request().postData() ?? 'null'));
			return route.fulfill({ json: {} });
		}
		if (method === 'com.suibari.nagi.getMutes')
			return route.fulfill({
				json: {
					actors: [],
					tags: [],
					contents: [
						{
							subjectType: 'emoji',
							subject: emoji('guide1').uri,
							createdAt: '2026-12-20T00:00:00Z',
						},
					],
				},
			});
		return route.fulfill({ json: { generations: [], items: [], records: [] } });
	});
	return { guideRequests, reports };
}

const recentItems = (page: Page) =>
	page.locator('#emoji-panel-guide [data-section="recent"] .emoji-guide-item');
const guideItems = (page: Page) =>
	page.locator('#emoji-panel-guide [data-section="popular"] .emoji-guide-item');
const itemNames = (page: Page) =>
	guideItems(page).locator('.emoji-guide-meta strong').allTextContents();

async function signIn(page: Page) {
	// 起動時のセッション復元が終わってから差し込む（途中で入れると復元で消える）。
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toBeVisible();
	await page.evaluate(async () => {
		// @ts-expect-error Vite resolves the browser module.
		const { session } = await import('/src/lib/oauth/session.svelte.ts');
		session.set({
			did: 'did:plc:emoji-guide',
			getTokenInfo: async () => ({ scope: 'atproto' }),
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
		});
	});
	// 未ログインでもタブは出る（ずかんのため）ので、ログイン後の中身が描かれるのを待つ。
	await expect(page.locator('.emoji-settings-tabs')).toBeVisible();
	await expect(page.locator('.emoji-custom-section .signed-out-notice')).toHaveCount(0);
}

test('未ログインでもずかんを見られ、上に新着6個、下によく使われている絵文字30個を、順位や回数なしで並べる（EMOJI-11）', async ({
	page,
}) => {
	const { guideRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await expect(page.getByRole('tab', { name: 'えもじずかん' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
	await expect(page.getByRole('heading', { name: '最近登録された絵文字' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'よく使われている絵文字' })).toBeVisible();
	// 新着は新しい順のまま6個。
	await expect(recentItems(page)).toHaveCount(6);
	await expect(recentItems(page).first()).toContainText(':new0:');
	await expect(recentItems(page).first()).toContainText('new0の解説だよ');
	await expect(guideItems(page)).toHaveCount(30);
	// ずかんには長い版を出し、ホバー用の短い版は出さない（API-35）。
	await expect(page.locator('#emoji-panel-guide')).not.toContainText('の短い解説');
	// 順位・回数・人気を出さない。
	await expect(page.locator('#emoji-panel-guide')).not.toContainText(
		/\d+\s*位|\d+\s*回|ランキング|\d+\s*(uses|times)/,
	);
	// 使われた順のまま並べない（順位に見えないように混ぜる）。
	const shown = await itemNames(page);
	const responseOrder = POPULAR.slice(0, 30).map((item) => item.emoji.name);
	expect(shown).not.toEqual(responseOrder);
	expect(guideRequests[0]).toContain('recentLimit=9');
	expect(guideRequests[0]).toContain('popularLimit=40');
	// ほかのタブはログインを促す。
	await page.getByRole('tab', { name: 'えもじをつくる' }).click();
	await expect(page.getByRole('tabpanel')).toContainText('ログイン');
});

test('未ログインでお気に入りを押すとログインへ進み、戻り先をずかんにする', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji?tab=guide');
	await guideItems(page)
		.first()
		.getByRole('button', { name: /お気に入りに追加/ })
		.click();
	await expect(page).toHaveURL(/\/login/);
	expect(await page.evaluate(() => Object.values(localStorage).includes('/emoji?tab=guide'))).toBe(
		true,
	);
});

test('ログイン中はお気に入りに追加・解除でき、ミュートした絵文字は出さない', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await expect(guideItems(page)).toHaveCount(30);
	await expect(page.locator('#emoji-panel-guide')).not.toContainText(':guide1:');
	const first = recentItems(page).first();
	await first.getByRole('button', { name: /お気に入りに追加/ }).click();
	await expect(first.getByRole('button', { name: /お気に入りから外す/ })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	// 上のお気に入りの編集にも並ぶ。
	await expect(page.locator('.emoji-favorites-section img[alt="new0"]')).toBeVisible();
	await first.getByRole('button', { name: /お気に入りから外す/ }).click();
	await expect(first.getByRole('button', { name: /お気に入りに追加/ })).toBeVisible();
});

test('開き直すと、よく使われている絵文字の並びが変わる', async ({ page }) => {
	await mock(page);
	await page.goto('/emoji?tab=guide');
	await expect(guideItems(page)).toHaveCount(30);
	const orders = new Set([JSON.stringify(await itemNames(page))]);
	for (let i = 0; i < 3 && orders.size < 2; i++) {
		await page.reload();
		await expect(guideItems(page)).toHaveCount(30);
		orders.add(JSON.stringify(await itemNames(page)));
	}
	expect(orders.size).toBeGreaterThan(1);
	await expect(page.getByRole('button', { name: 'ほかの絵文字を見る' })).toHaveCount(0);
});

test('ずかんから解説を報告できる。解説の無い絵文字には出さない（EMOJI-12）', async ({ page }) => {
	const { reports } = await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await expect(recentItems(page)).toHaveCount(6);
	await expect(
		page.locator('#emoji-panel-guide .emoji-guide-item', { hasText: ':newplain:' }),
	).toHaveCount(0);
	await recentItems(page).first().getByRole('button', { name: '解説を報告 :new0:' }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog).toHaveAccessibleName('この絵文字の解説を報告');
	// 絵文字ページの label・input の一括スタイルで、選択肢の行が崩れない。
	const radio = dialog.getByRole('radio', { name: '人を傷つける内容' });
	expect((await radio.boundingBox())?.width ?? 0).toBeLessThan(40);
	expect(
		await radio.evaluate((el) => getComputedStyle(el.closest('label') as Element).marginTop),
	).toBe('0px');
	const hint = dialog.getByRole('textbox', { name: '正しい元ネタ（任意）' });
	expect(
		await dialog.getByText('正しい元ネタ（任意）').evaluate((el) => getComputedStyle(el).marginTop),
	).toBe('0px');
	expect(await hint.evaluate((el) => getComputedStyle(el).paddingTop)).toBe('8px');
	await radio.check();
	await dialog.getByRole('button', { name: '報告する' }).click();
	await expect(dialog).toContainText('報告を受け付けました');
	expect(reports).toEqual([{ emoji: emoji('new0').uri, reason: 'hurtful' }]);
	// 報告しても解説は出たまま。
	await dialog.getByRole('button', { name: '閉じる' }).click();
	await expect(recentItems(page).first()).toContainText('new0の解説だよ');
});

test('未ログインで解説を報告しようとするとログインへ進み、戻り先をずかんにする', async ({
	page,
}) => {
	const { reports } = await mock(page);
	await page.goto('/emoji?tab=guide');
	await recentItems(page)
		.first()
		.getByRole('button', { name: /解説を報告/ })
		.click();
	await expect(page).toHaveURL(/\/login/);
	expect(reports).toEqual([]);
	expect(await page.evaluate(() => Object.values(localStorage).includes('/emoji?tab=guide'))).toBe(
		true,
	);
});

test('取得に失敗したら、そのことと試し直す操作を示す', async ({ page }) => {
	await mock(page, { fail: true });
	await page.goto('/emoji?tab=guide');
	const alert = page.locator('#emoji-panel-guide .emoji-guide-error');
	await expect(alert.getByRole('alert')).toContainText('えもじずかんを読み込めませんでした');
	await expect(alert.getByRole('button', { name: 'もう一度' })).toBeVisible();
});

test('英語表示では英語の解説を出す', async ({ page }) => {
	await mock(page, { locale: 'en' });
	await page.goto('/emoji?tab=guide');
	await expect(page.getByRole('tab', { name: 'Emoji guide' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Recently added' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Often used on Nagi' })).toBeVisible();
	await expect(recentItems(page).first()).toContainText('"new0" explained in English.');
});
