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

/**
 * 新着9個（解説なしを1つ含む）と、よく使われている21個（使われた順）。よく使われている側には、
 * 新着にも出る絵文字とミュートした絵文字を1つずつ含むので、並ぶのは19個。
 */
const RECENT = [
	...Array.from({ length: 8 }, (_, i) => explained(`new${i}`)),
	{ emoji: emoji('newplain') },
];
const POPULAR = [
	explained('new0'),
	...Array.from({ length: 20 }, (_, i) => explained(`guide${i}`)),
];
/** 検索の応答。解説の無い絵文字とミュートした絵文字を含む30個。 */
const FOUND = [
	emoji('foundplain'),
	emoji('guide1'),
	...Array.from({ length: 28 }, (_, i) => emoji(`found${i}`)),
];

type MockOptions = {
	locale?: string;
	fail?: boolean;
	/** AppView が受け付ける popularLimit の上限。 */
	popularMax?: number;
	failSearches?: number;
};

async function mock(
	page: Page,
	{ locale = 'ja', fail = false, popularMax = 120, failSearches = 0 }: MockOptions = {},
) {
	const guideRequests: string[] = [];
	const searches: URLSearchParams[] = [];
	const explanationRequests: string[][] = [];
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
			if (Number(url.searchParams.get('popularLimit')) > popularMax)
				return route.fulfill({ status: 400, json: { error: 'invalid_request' } });
			return route.fulfill({ json: { recent: RECENT, popular: POPULAR } });
		}
		if (method === 'com.suibari.nagi.searchEmojis') {
			searches.push(url.searchParams);
			if (searches.length <= failSearches)
				return route.fulfill({ status: 500, json: { error: 'InternalServerError' } });
			const none = url.searchParams.get('q') === 'みつからない';
			return route.fulfill({ json: { emojis: none ? [] : FOUND } });
		}
		if (method === 'com.suibari.nagi.getEmojiExplanations') {
			const uris = url.searchParams.getAll('uris');
			explanationRequests.push(uris);
			return route.fulfill({
				json: {
					explanations: uris.flatMap((uri) => {
						const name = uri.split('/').pop() ?? '';
						return name === 'foundplain' ? [] : [{ uri, ...explained(name).explanation }];
					}),
				},
			});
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
	return { guideRequests, searches, explanationRequests, reports };
}

const recentItems = (page: Page) =>
	page.locator('#emoji-panel-guide [data-section="recent"] .emoji-guide-item');
const guideItems = (page: Page) =>
	page.locator('#emoji-panel-guide [data-section="popular"] .emoji-guide-item');
const resultItems = (page: Page) =>
	page.locator('#emoji-panel-guide [data-section="results"] .emoji-guide-item');
const itemNames = (page: Page) => guideItems(page).locator('.emoji-guide-name').allTextContents();
const searchBox = (page: Page) => page.getByRole('searchbox', { name: '絵文字を名前や意味で探す' });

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

test('未ログインでもずかんを見られ、検索・新着・よく使われている絵文字の順に、8個ずつ順位や回数なしで並べる（EMOJI-11）', async ({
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
	const order = await Promise.all(
		[searchBox(page), recentItems(page).first(), guideItems(page).first()].map(
			async (part) => (await part.boundingBox())?.y ?? 0,
		),
	);
	expect(order).toEqual([...order].sort((a, b) => a - b));
	// 新着は新しい順のまま8個。
	await expect(recentItems(page)).toHaveCount(8);
	await expect(recentItems(page).first()).toContainText(':new0:');
	await expect(recentItems(page).first()).toContainText('new0の解説だよ');
	await expect(guideItems(page)).toHaveCount(8);
	// 解説は枠だけで見せ、botたんの絵や矢印は付けない。
	const explanation = recentItems(page).first().locator('.emoji-guide-explanation');
	await expect(explanation).toHaveCSS('border-top-width', '1px');
	expect(
		await explanation.evaluate((el) => [
			getComputedStyle(el, '::before').content,
			getComputedStyle(el, '::after').content,
		]),
	).toEqual(['none', 'none']);
	await expect(recentItems(page).first().locator('img')).toHaveCount(1);
	// ずかんには長い版を出し、ホバー用の短い版は出さない（API-35）。
	await expect(page.locator('#emoji-panel-guide')).not.toContainText('の短い解説');
	// 順位・回数・人気を出さない。
	await expect(page.locator('#emoji-panel-guide')).not.toContainText(
		/\d+\s*位|\d+\s*回|ランキング|\d+\s*(uses|times)/,
	);
	// 使われた順のまま並べない（順位に見えないように混ぜる）。
	const shown = await itemNames(page);
	const responseOrder = POPULAR.slice(1, 9).map((item) => item.emoji.name);
	expect(shown).not.toEqual(responseOrder);
	expect(guideRequests[0]).toContain('recentLimit=12');
	expect(guideRequests[0]).toContain('popularLimit=100');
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
	await page.getByRole('button', { name: 'よく使われている絵文字をもっと見る' }).click();
	await page.getByRole('button', { name: 'よく使われている絵文字をもっと見る' }).click();
	await expect(guideItems(page)).toHaveCount(19);
	expect(await itemNames(page)).not.toContain(':guide1:');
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
	await expect(guideItems(page)).toHaveCount(8);
	const orders = new Set([JSON.stringify(await itemNames(page))]);
	for (let i = 0; i < 3 && orders.size < 2; i++) {
		await page.reload();
		await expect(guideItems(page)).toHaveCount(8);
		orders.add(JSON.stringify(await itemNames(page)));
	}
	expect(orders.size).toBeGreaterThan(1);
});

test('ずかんから解説を報告できる。解説の無い絵文字には出さない（EMOJI-12）', async ({ page }) => {
	const { reports } = await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await expect(recentItems(page)).toHaveCount(8);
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

test('もっと見るで8個ずつ足し、シャッフルで別の8個に替える。新着の絵文字は重ねない（EMOJI-11）', async ({
	page,
}) => {
	const { guideRequests } = await mock(page);
	await page.goto('/emoji?tab=guide');
	const more = page.getByRole('button', { name: 'よく使われている絵文字をもっと見る' });
	const shuffle = page.getByRole('button', { name: 'よく使われている絵文字をシャッフルする' });
	await expect(guideItems(page)).toHaveCount(8);
	const first = await itemNames(page);

	await shuffle.click();
	await expect(guideItems(page)).toHaveCount(8);
	const second = await itemNames(page);
	expect(second.filter((name) => first.includes(name))).toEqual([]);

	await more.click();
	await expect(guideItems(page)).toHaveCount(16);
	expect((await itemNames(page)).slice(0, 8)).toEqual(second);
	await more.click();
	await expect(guideItems(page)).toHaveCount(20);
	await expect(more).toHaveCount(0);
	const all = await itemNames(page);
	expect(new Set(all).size).toBe(20);
	expect(all).not.toContain(':new0:');

	await shuffle.click();
	await expect(guideItems(page)).toHaveCount(8);
	await expect(more).toBeVisible();
	// 手元の一覧だけで切り替え、引き直さない。
	expect(guideRequests).toHaveLength(1);
});

test('AppViewが100件を受け付けないときは60件で引き直す（EMOJI-11）', async ({ page }) => {
	const { guideRequests } = await mock(page, { popularMax: 60 });
	await page.goto('/emoji?tab=guide');
	await expect(guideItems(page)).toHaveCount(8);
	await expect(page.locator('#emoji-panel-guide [role="alert"]')).toHaveCount(0);
	expect(guideRequests.map((value) => new URLSearchParams(value).get('popularLimit'))).toEqual([
		'100',
		'60',
	]);
});

test('検索結果に解説カードを出し、空に戻すと元の一覧に戻る（EMOJI-13）', async ({ page }) => {
	const { searches, explanationRequests, reports } = await mock(page);
	await page.goto('/emoji');
	await signIn(page);
	await page.getByRole('tab', { name: 'えもじずかん' }).click();
	await expect(guideItems(page)).toHaveCount(8);
	const before = await itemNames(page);
	const url = page.url();

	await searchBox(page).pressSequentially('ねこ', { delay: 20 });
	await expect(resultItems(page)).toHaveCount(20);
	await expect(guideItems(page)).toHaveCount(0);
	await expect(recentItems(page)).toHaveCount(0);
	// 続けて打った分は1回の問い合わせにまとめ、Unicode絵文字は求めない。
	expect(searches.map((params) => params.get('q'))).toEqual(['ねこ']);
	expect(searches[0].get('semantic')).toBe('true');
	expect(searches[0].has('includeUnicode')).toBe(false);
	expect(explanationRequests).toHaveLength(1);
	// 並びは応答のまま。ミュートした絵文字は除き、解説の無い絵文字は名前だけを出す。
	await expect(resultItems(page).nth(0)).toContainText(':foundplain:');
	await expect(resultItems(page).nth(0).locator('.emoji-guide-explanation')).toHaveCount(0);
	await expect(resultItems(page).nth(1).locator('.emoji-guide-explanation')).toHaveText(
		'found0の解説だよ',
	);
	await expect(page.locator('[data-section="results"]')).not.toContainText(':guide1:');
	// 検索語はURLに残さない。
	expect(page.url()).toBe(url);

	// 検索結果からも、お気に入りと報告ができる。
	const found = resultItems(page).nth(1);
	await found.getByRole('button', { name: /お気に入りに追加/ }).click();
	await expect(found.getByRole('button', { name: /お気に入りから外す/ })).toBeVisible();
	await found.getByRole('button', { name: '解説を報告 :found0:' }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('radio', { name: 'その他' }).check();
	await dialog.getByRole('button', { name: '報告する' }).click();
	await expect(dialog).toContainText('報告を受け付けました');
	expect(reports).toEqual([{ emoji: emoji('found0').uri, reason: 'other' }]);
	await dialog.getByRole('button', { name: '閉じる' }).click();

	await searchBox(page).fill('');
	await expect(resultItems(page)).toHaveCount(0);
	await expect(recentItems(page)).toHaveCount(8);
	expect(await itemNames(page)).toEqual(before);
});

test('見つからないときと検索に失敗したときを区別し、失敗は試し直せる（EMOJI-13）', async ({
	page,
}) => {
	const { searches } = await mock(page, { failSearches: 1 });
	await page.goto('/emoji?tab=guide');
	const panel = page.locator('#emoji-panel-guide');
	await searchBox(page).fill('ねこ');
	await expect(panel.getByRole('alert')).toContainText('絵文字を検索できませんでした');
	await panel.getByRole('button', { name: 'もう一度' }).click();
	await expect(resultItems(page)).toHaveCount(20);
	await searchBox(page).fill('みつからない');
	await expect(panel).toContainText('絵文字が見つかりませんでした。別の言葉でお試しください。');
	expect(searches).toHaveLength(3);
});

test('一覧の取得に失敗していても検索できる（EMOJI-13）', async ({ page }) => {
	await mock(page, { fail: true });
	await page.goto('/emoji?tab=guide');
	await expect(page.locator('#emoji-panel-guide [role="alert"]')).toBeVisible();
	await searchBox(page).fill('ねこ');
	await expect(resultItems(page)).toHaveCount(20);
});

test('英語表示では検索とシャッフルも英語で出す', async ({ page }) => {
	await mock(page, { locale: 'en' });
	await page.goto('/emoji?tab=guide');
	await expect(page.getByRole('button', { name: 'Shuffle emoji often used on Nagi' })).toHaveText(
		'Shuffle',
	);
	await expect(page.getByRole('button', { name: 'Show more emoji often used on Nagi' })).toHaveText(
		'Show more',
	);
	await page.getByRole('searchbox', { name: 'Find emoji by name or meaning' }).fill('cat');
	await expect(page.getByRole('heading', { name: 'Search results' })).toBeVisible();
	await expect(resultItems(page).filter({ hasText: ':found0:' })).toContainText(
		'"found0" explained in English.',
	);
});
