import { expect, test, type Locator, type Page } from '@playwright/test';
import type { FeedItem } from '../../src/lib/api/types';

const SHARE_LABELS = ['Nagiでシェア', 'Blueskyでシェア', 'Xでシェア', 'リンクをコピー'];
const author = { did: 'did:plc:share-author', handle: 'author.example', displayName: '書いた人' };
const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
const post: FeedItem = {
	uri: `at://${author.did}/com.suibari.nagi.post/root`,
	cid,
	author,
	text: '共有された投稿の本文',
	createdAt: '2026-11-01T00:00:00Z',
	indexedAt: '2026-11-01T00:00:00Z',
	reactions: [],
	isBot: false,
	isAffirmation: false,
};

test.beforeEach(async ({ page, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		const opened: string[] = [];
		Object.assign(window, { __opened: opened });
		window.open = ((url?: string | URL) => {
			opened.push(String(url));
			return null;
		}) as typeof window.open;
	});
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: { cards: [], drafts: [], folders: [], items: [], records: [], uris: [] },
		}),
	);
});

async function shareGroup(section: Locator) {
	const group = section.getByRole('group', { name: 'シェア' });
	await expect(group.getByRole('button')).toHaveText(SHARE_LABELS);
	return group;
}

const openedUrls = (page: Page) =>
	page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test.describe('スレッド（FEED-15）', () => {
	const threadUrl = `/thread/${author.did}/root`;

	test('未ログインでは会話・紹介・シェアの順に並び、Xへ固定文とスレッドのURLを渡す', async ({
		page,
	}) => {
		await page.route('**/xrpc/com.suibari.nagi.getThread?*', (route) =>
			route.fulfill({ json: { thread: { post, replies: [] } } }),
		);
		await page.goto(threadUrl);
		const share = page.locator('article.thread-unit + .hero + .page-share');
		await expect(share.getByRole('heading', { name: 'この会話をシェア' })).toBeVisible();
		const group = await shareGroup(share);

		await group.getByRole('button', { name: 'Xでシェア' }).click();
		const [x] = (await openedUrls(page)).map((value) => new URL(value));
		expect(x.searchParams.get('text')).toBe('Nagiでの会話です');
		expect(new URL(x.searchParams.get('url')!).pathname).toBe(threadUrl);
		expect(x.searchParams.get('text')).not.toContain(post.text);
	});

	for (const [state, flags] of [
		['こっそり', { threadKossori: true }],
		['削除済み', { deleted: true }],
		['利用不可', { deleted: true, unavailableReason: 'processing-failed' }],
	] as const satisfies ReadonlyArray<readonly [string, Partial<FeedItem>]>) {
		test(`${state}のスレッドにはシェアを出さない`, async ({ page }) => {
			await page.route('**/xrpc/com.suibari.nagi.getThread?*', (route) =>
				route.fulfill({ json: { thread: { post: { ...post, ...flags }, replies: [] } } }),
			);
			await page.goto(threadUrl);
			await expect(page.locator('article.thread-unit')).toBeVisible();
			await expect(page.locator('html')).not.toHaveAttribute('data-oauth-pending');
			await expect(page.locator('.page-share')).toHaveCount(0);
		});
	}
});

test('ニュースはNagiのニュースページを共有し、外部記事のURLにしない（NEWS-12）', async ({
	page,
}) => {
	const rkey = 'share-test';
	const news = {
		uri: `at://did:plc:newsbot/com.suibari.nagi.news/${rkey}`,
		cid: 'news-cid',
		articleId: rkey,
		url: 'https://example.com/external-article',
		title: 'シェアのテスト記事',
		botComment: 'botたんのコメントです。',
		lang: 'ja',
		createdAt: '2026-11-26T00:00:00Z',
		indexedAt: '2026-11-26T00:00:00Z',
		reactions: [],
	};
	await page.route('**/xrpc/com.suibari.nagi.getPositiveNews?*', (route) =>
		route.fulfill({ json: { items: [news], hasMore: false } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getNewsItem?*', (route) =>
		route.fulfill({ json: { news } }),
	);
	await page.goto('/news');
	await page
		.locator('.news-feed > .news-card')
		.getByRole('link', { name: news.title, exact: true })
		.click();
	await expect(page).toHaveURL(new RegExp(`/news/${rkey}$`));

	const share = page.locator('.news-permalink + .hero + .page-share');
	await expect(share.getByRole('heading', { name: 'このニュースをシェア' })).toBeVisible();
	const group = await shareGroup(share);
	await group.getByRole('button', { name: 'リンクをコピー' }).click();
	await expect(group.getByRole('button', { name: 'コピーしました' })).toBeVisible();
	expect(new URL(await clipboard(page)).pathname).toBe(`/news/${rkey}`);

	await group.getByRole('button', { name: 'Blueskyでシェア' }).click();
	const [bluesky] = (await openedUrls(page)).map((value) => new URL(value));
	const body = bluesky.searchParams.get('text')!;
	expect(body.startsWith(news.title)).toBe(true);
	expect(body).toContain(`/news/${rkey}`);
	expect(body).not.toContain(news.url);
});

test('ブログはリアクションの操作の後ろ・関連記事の前に置き、記事タイトルで共有する（BLOG-09）', async ({
	page,
}) => {
	const rkey = 'share-article';
	const title = 'シェアのテスト記事';
	const article = {
		...post,
		uri: `at://${author.did}/com.suibari.nagi.post/${rkey}`,
		text: `# ${title}\n\n本文です。`,
		article: true,
	};
	await page.route('**/xrpc/com.suibari.nagi.listIndexableBlogs**', (route) =>
		route.fulfill({
			json: { hasMore: false, items: [{ ...article, tags: ['テスト'] }] },
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.getThread?*', (route) =>
		route.fulfill({ json: { thread: { post: article, replies: [] } } }),
	);
	await page.route('**/xrpc/com.atproto.repo.getRecord**', (route) =>
		route.fulfill({ status: 404, json: { error: 'RecordNotFound' } }),
	);
	await page.goto('/blog');
	await page.locator(`[data-post-uri$="/${rkey}"]`).getByRole('link').first().click();
	await expect(page).toHaveURL(new RegExp(`/blog/${author.did}/${rkey}$`));

	const share = page.locator('.blog-interactions-end + .page-share');
	await expect(share.getByRole('heading', { name: 'この記事をシェア' })).toBeVisible();
	const group = await shareGroup(share);
	await group.getByRole('button', { name: 'Xでシェア' }).click();
	const [x] = (await openedUrls(page)).map((value) => new URL(value));
	expect(x.searchParams.get('text')).toBe(title);
	expect(new URL(x.searchParams.get('url')!).pathname).toBe(`/blog/${author.did}/${rkey}`);
	// 未ログインの紹介は従来どおり記事とコメントの後ろ。
	await expect(page.locator('.blog-article + .blog-introduction')).toBeVisible();
});

test.describe('ポストのURLのコピー（FEED-16）', () => {
	async function openMenu(page: Page, testId: string) {
		await page.getByTestId(testId).getByRole('button', { name: 'その他の投稿操作' }).click();
		return page.getByRole('menu');
	}

	test('自分のクロスポストにはNagiとBlueskyのURLのコピーを出す', async ({ page }) => {
		await page.goto('/dev/e2e/crosspost');
		const menu = await openMenu(page, 'crossposted');
		await expect(menu.getByRole('menuitem', { name: 'NagiのURLをコピー' })).toBeVisible();
		await menu.getByRole('menuitem', { name: 'BlueskyのURLをコピー' }).click();
		await expect(page.getByRole('status').getByText('URLをコピーしました')).toBeVisible();
		expect(await clipboard(page)).toBe(
			'https://bsky.app/profile/did:plc:crosspost-viewer/post/root',
		);

		await (
			await openMenu(page, 'crossposted')
		)
			.getByRole('menuitem', { name: 'NagiのURLをコピー' })
			.click();
		expect(new URL(await clipboard(page)).pathname).toBe(
			'/thread/did:plc:crosspost-viewer/crossposted',
		);
	});

	for (const testId of ['other', 'local']) {
		test(`クロスポストの参照が無いポスト（${testId}）にはNagiのURLのコピーだけを出す`, async ({
			page,
		}) => {
			await page.goto('/dev/e2e/crosspost');
			const menu = await openMenu(page, testId);
			await expect(menu.getByRole('menuitem', { name: 'NagiのURLをコピー' })).toBeVisible();
			await expect(menu.getByRole('menuitem', { name: 'BlueskyのURLをコピー' })).toHaveCount(0);
		});
	}
});
