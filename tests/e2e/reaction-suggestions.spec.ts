import { expect, test, type Page, type Route } from '@playwright/test';

const emoji = (name: string, extra: Record<string, unknown> = {}) => ({
	uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: 'did:plc:emoji-maker',
	name: `:${name}:`,
	url: `/api/emoji-asset/${name}`,
	mediaType: 'image/png',
	...extra,
});
const suggestions = [
	{
		emoji: emoji('neko'),
		explanation: {
			ja: 'ねこがくつろいでいるときに使います。',
			en: '"Neko" means "cat." Use it for relaxed, cozy moments.',
		},
	},
	// 自分が付けたリアクションの絵文字と全体非表示の絵文字は除かれる。
	{ emoji: emoji('inu') },
	{ emoji: emoji('okotta', { operatorHidden: true }) },
	{ emoji: emoji('hinata'), explanation: { ja: 'ひなたぼっこ。', en: '' } },
	{ emoji: emoji('suya') },
	{ emoji: emoji('yoru') },
];

type SuggestHandler = (route: Route) => Promise<void>;

async function open(page: Page, options: { locale?: 'ja' | 'en'; suggest?: SuggestHandler } = {}) {
	const requests: unknown[] = [];
	await page.addInitScript((locale) => {
		localStorage.setItem('nagi-locale', locale);
		localStorage.setItem('nagi:emoji-favorites:v1', JSON.stringify([]));
		localStorage.setItem(
			'nagi:reaction-usage:v2',
			JSON.stringify([{ kind: 'unicode', emoji: '😊', count: 3, lastUsedAt: 2 }]),
		);
	}, options.locale ?? 'ja');
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
		}),
	);
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		if (method === 'com.suibari.nagi.suggestEmojis') {
			requests.push(route.request().postDataJSON());
			if (options.suggest) await options.suggest(route);
			else await route.fulfill({ json: { emojis: suggestions } });
			return;
		}
		// 書き込みが失敗するとリアクションが元へ戻るので、成功した応答を返す。
		await route.fulfill({
			json: {
				uri: 'at://did:plc:suggest-viewer/com.suibari.nagi.reaction/3new',
				cid: 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi',
				storage: 'appview',
				items: [],
				emojis: [],
				explanations: [],
				drafts: [],
			},
		});
	});
	await page.goto('/dev/e2e/reaction-suggestions');
	return requests;
}

const openPalette = async (page: Page, testId: string, label = 'リアクションする') => {
	await page.getByTestId(testId).getByRole('button', { name: label, exact: true }).click();
	return page.locator('.reaction-quick-picker');
};

test('パレットを開いたときだけ、URIでおすすめを引いて3つ出す（EMOJI-15）', async ({ page }) => {
	const requests = await open(page);
	await expect(page.getByTestId('nagi-post')).toBeVisible({ timeout: 30_000 });
	expect(requests).toEqual([]);

	const palette = await openPalette(page, 'nagi-post');
	const row = palette.locator('.reaction-suggest');
	await expect(row.locator('.reaction-quick-label')).toContainText('おすすめ');
	await expect(row.locator('.reaction-quick-item')).toHaveCount(3);
	const names = row.getByRole('button');
	await expect(names.nth(0)).toHaveAccessibleName('neko でリアクション');
	await expect(names.nth(1)).toHaveAccessibleName('hinata でリアクション');
	await expect(names.nth(2)).toHaveAccessibleName('suya でリアクション');
	// 本文は送らない。自分のリアクション1つ分を見込んで多めに頼む。
	expect(requests).toEqual([
		{ uri: 'at://did:plc:suggest-author/com.suibari.nagi.post/3post', limit: 9 },
	]);
	// おすすめは最上部。
	const labels = await palette.locator('.reaction-quick-label').allTextContents();
	expect(labels[0]).toContain('おすすめ');
	await expect(
		row.getByRole('button', { name: 'neko でリアクション' }),
	).toHaveAccessibleDescription('ねこがくつろいでいるときに使います。');
});

test('ホバーで意味を見出しの行に1行出し、離すと戻す', async ({ page }) => {
	await open(page);
	const palette = await openPalette(page, 'nagi-post');
	const row = palette.locator('.reaction-suggest');
	const meaning = row.locator('.reaction-suggest-meaning');
	const before = await row.boundingBox();
	await row.getByRole('button', { name: 'neko でリアクション' }).hover();
	await expect(meaning).toHaveText(':neko: ねこがくつろいでいるときに使います。');
	expect((await row.boundingBox())?.height).toBe(before?.height);
	await palette.locator('.reaction-quick-label').first().hover();
	await expect(meaning).toHaveCount(0);
});

test('英語表示では英語の意味を出し、英語の解説が無ければ名前だけにする', async ({ page }) => {
	await open(page, { locale: 'en' });
	const palette = await openPalette(page, 'nagi-post', 'React');
	const row = palette.locator('.reaction-suggest');
	await expect(row.locator('.reaction-quick-label')).toContainText('Suggested');
	await row.getByRole('button', { name: 'React with neko' }).hover();
	await expect(row.locator('.reaction-suggest-meaning')).toHaveText(
		':neko: "Neko" means "cat." Use it for relaxed, cozy moments.',
	);
	await row.getByRole('button', { name: 'React with hinata' }).hover();
	await expect(row.locator('.reaction-suggest-meaning')).toHaveText(':hinata:');
});

test('候補を押すとすぐにリアクションを送ってパレットを閉じる', async ({ page }) => {
	await open(page);
	const palette = await openPalette(page, 'nagi-post');
	await palette
		.locator('.reaction-suggest')
		.getByRole('button', { name: 'neko でリアクション' })
		.click();
	await expect(palette).toHaveCount(0);
	await expect(
		page.getByTestId('nagi-post').locator('.reactions').getByRole('button', {
			name: 'neko でリアクション',
		}),
	).toHaveAttribute('aria-pressed', 'true');
});

test('ブログにも出し、こっそりには出さず問い合わせもしない', async ({ page }) => {
	const requests = await open(page);
	let palette = await openPalette(page, 'blog-post');
	await expect(palette.locator('.reaction-suggest .reaction-quick-item')).toHaveCount(3);
	await page.keyboard.press('Escape');
	await expect(palette).toHaveCount(0);

	palette = await openPalette(page, 'kossori-post');
	await expect(palette.locator('.reaction-quick-label').first()).toBeVisible();
	await expect(palette.locator('.reaction-suggest')).toHaveCount(0);
	expect(requests).toHaveLength(1);
});

test('読み込み中は空の枠、失敗と候補なしは同じ高さの1行で示す', async ({ page }) => {
	let release: () => void = () => undefined;
	const gate = new Promise<void>((resolve) => (release = resolve));
	await open(page, {
		suggest: async (route) => {
			await gate;
			await route.fulfill({ status: 503, json: { error: 'UpstreamUnavailable' } });
		},
	});
	const palette = await openPalette(page, 'nagi-post');
	const row = palette.locator('.reaction-suggest');
	await expect(row).toHaveAttribute('aria-busy', 'true');
	await expect(row.locator('.reaction-suggest-placeholder')).toHaveCount(3);
	const loading = await row.boundingBox();
	release();
	await expect(row).toContainText('おすすめを読み込めませんでした');
	expect((await row.boundingBox())?.height).toBe(loading?.height);
	// ほかの操作は続けられる。
	await expect(palette.getByRole('button', { name: '😊 でリアクション' })).toBeVisible();
});

test('候補が無いときは、見つからなかったことを示す', async ({ page }) => {
	await open(page, {
		suggest: (route) => route.fulfill({ json: { emojis: [{ emoji: emoji('inu') }] } }),
	});
	const palette = await openPalette(page, 'nagi-post');
	await expect(palette.locator('.reaction-suggest')).toContainText(
		'この投稿に合う絵文字は見つかりませんでした',
	);
});

test('AppViewにAPIが無いときと権限が無いときは行ごと出さない（API-38）', async ({ page }) => {
	await open(page, {
		suggest: (route) => route.fulfill({ status: 501, json: { error: 'MethodNotImplemented' } }),
	});
	const palette = await openPalette(page, 'nagi-post');
	await expect(palette.getByRole('button', { name: '😊 でリアクション' })).toBeVisible();
	await expect(palette.locator('.reaction-suggest')).toHaveCount(0);
});

test('候補の文脈メニューから絵文字ミュートすると、その場で行から消える（EMOJI-06・EMOJI-07）', async ({
	page,
}) => {
	await open(page);
	const palette = await openPalette(page, 'nagi-post');
	const row = palette.locator('.reaction-suggest');
	await row.getByRole('button', { name: 'neko でリアクション' }).click({ button: 'right' });
	await page.getByRole('menuitem', { name: '絵文字ミュート' }).click();
	await expect(row.getByRole('button', { name: 'neko でリアクション' })).toHaveCount(0);
	await expect(row.locator('.reaction-quick-item')).toHaveCount(2);
});
