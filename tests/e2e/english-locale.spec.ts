import { expect, test } from '@playwright/test';

// 英語表示で日本語が残らないことの確認（I18N-06・SEO-07）。
const SHOTS = process.env.NAGI_SCREENSHOT_DIR;
const shot = (name: string) => (SHOTS ? { path: `${SHOTS}/${name}`, fullPage: true } : undefined);

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'en'));
	await page.route('**/plc.directory/**', (route) =>
		route.fulfill({
			json: { service: [{ id: '#atproto_pds', serviceEndpoint: 'https://pds.example' }] },
		}),
	);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: { cards: [], drafts: [], folders: [], items: [], records: [], uris: [] },
		}),
	);
});

test('アプリ連携の並べ替えの読み上げ名とヒントを英語で出す', async ({ page }) => {
	await page.route('**/xrpc/com.atproto.repo.getRecord?*', (route) =>
		route.fulfill({
			json: {
				uri: 'at://did:plc:app-links-viewer/com.suibari.nagi.appLinks/self',
				value: {
					links: [
						{
							collection: 'xyz.example.play',
							label: 'Example Music',
							selection: 'latest',
							fields: [{ path: 'title' }],
						},
					],
				},
			},
		}),
	);
	await page.route('**/xrpc/com.atproto.repo.listRecords?*', (route) =>
		route.fulfill({
			json: {
				records: [
					{
						uri: 'at://did:plc:app-links-viewer/xyz.example.play/1',
						cid: 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi',
						value: { $type: 'xyz.example.play', title: 'Evening Song', artist: 'Sora' },
					},
				],
			},
		}),
	);
	await page.route('**/xrpc/com.atproto.repo.describeRepo?*', (route) =>
		route.fulfill({ json: { collections: [] } }),
	);
	await page.goto('/dev/e2e/app-links');
	const card = page.getByRole('button', {
		name: 'Change the order of Example Music (use the up and down keys to reorder)',
	});
	await expect(card).toBeVisible({ timeout: 20_000 });
	await expect(card).toHaveAttribute('title', 'Drag or use the up and down keys to reorder');
	await page.locator('#link-xyz\\.example\\.play').getByRole('button', { name: 'Edit' }).click();
	const field = page.locator('[data-choice-drag-handle]').first();
	await expect(field).toHaveAttribute(
		'aria-label',
		/^Change the order of .+ \(use the up and down keys to reorder\)$/,
	);
	await expect(page.locator('main')).not.toContainText('並び替え');
	const options = shot('app-links-en.png');
	if (options) await page.screenshot(options);
});

test('ニュースの個別ページは英語で取り直し、タブのタイトルも英語にする', async ({ page }) => {
	const rkey = 'english-news';
	const base = {
		uri: `at://did:plc:newsbot/com.suibari.nagi.news/${rkey}`,
		cid: 'news-cid',
		articleId: rkey,
		url: 'https://example.com/article',
		createdAt: '2026-12-14T00:00:00Z',
		indexedAt: '2026-12-14T00:00:00Z',
		publishedAt: '2026-12-14T00:00:00Z',
		reactions: [],
	};
	const ja = {
		...base,
		title: '水族館でペンギンの赤ちゃんが公開',
		botComment: 'かわいいね！',
		lang: 'ja',
	};
	const en = {
		...base,
		title: 'Baby penguin makes its debut at the aquarium',
		botComment: 'So cute! A tiny new friend to visit.',
		lang: 'en',
	};
	await page.route('**/xrpc/com.suibari.nagi.getNewsItem?*', (route) =>
		route.fulfill({
			json: { news: new URL(route.request().url()).searchParams.get('lang') === 'en' ? en : ja },
		}),
	);
	await page.goto(`/news/${rkey}`);
	await expect(page.locator('.news-permalink')).toContainText(en.title);
	await expect(page.locator('.news-permalink')).toContainText(en.botComment);
	await expect(page).toHaveTitle(`${en.title} — Positive News | Nagi`);
	await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', en.botComment);
	const options = shot('news-article-en.png');
	if (options) await page.screenshot(options);
});

test('英訳の無いニュースは日本語のまま出す', async ({ page }) => {
	const news = {
		uri: 'at://did:plc:newsbot/com.suibari.nagi.news/ja-only',
		cid: 'cid',
		articleId: 'ja-only',
		url: 'https://example.com/a',
		title: '日本語だけのニュース',
		botComment: 'よかったね',
		lang: 'ja',
		createdAt: '2026-12-14T00:00:00Z',
		indexedAt: '2026-12-14T00:00:00Z',
		reactions: [],
	};
	await page.route('**/xrpc/com.suibari.nagi.getNewsItem?*', (route) =>
		route.fulfill({ json: { news } }),
	);
	await page.goto('/news/ja-only');
	await expect(page.locator('.news-permalink')).toContainText(news.title);
	await expect(page).toHaveTitle(`${news.title} — Positive News | Nagi`);
});

test('ニュース一覧のタブのタイトルと説明を英語にする', async ({ page }) => {
	await page.goto('/news');
	await expect(page).toHaveTitle('Positive News — only bright news, every day | Nagi');
	await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
		'content',
		'Positive News — only bright news, every day | Nagi',
	);
	await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
		'href',
		'/manifest.en.webmanifest',
	);
	const options = shot('news-list-en.png');
	if (options) await page.screenshot({ ...options, fullPage: false });
});

test('英語で見ている人のポストのURLのコピーには lang=en を付ける', async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/dev/e2e/crosspost');
	await page.getByTestId('local').getByRole('button', { name: 'More post actions' }).click();
	await page
		.getByRole('menu')
		.getByRole('menuitem', { name: /Copy Nagi URL/ })
		.click();
	const copied = new URL(await page.evaluate(() => navigator.clipboard.readText()));
	expect(copied.pathname).toMatch(/^\/thread\/did:plc:[^/]+\/local$/);
	expect(copied.searchParams.get('lang')).toBe('en');
});
