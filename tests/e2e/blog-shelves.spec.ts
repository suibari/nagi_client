import { expect, test, type Page } from '@playwright/test';

const cid = 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi';
const avatar =
	'data:image/svg+xml,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#8ab"/></svg>',
	);
const authors = {
	piri: { did: 'did:plc:shelf-piri', handle: 'piri.example', displayName: 'ぴり', avatar },
	sui: { did: 'did:plc:shelf-sui', handle: 'sui.example', displayName: 'すい' },
	hiro: { did: 'did:plc:shelf-hiro', handle: 'hiro.example', displayName: 'ひろ' },
};
type Author = (typeof authors)[keyof typeof authors];
const blog = (rkey: string, title: string, day: number, author: Author, tags?: string[]) => ({
	uri: `at://${author.did}/site.standard.document/${rkey}`,
	text: `# ${title}\n\n${title}の本文です。`,
	createdAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`,
	indexedAt: `2026-11-${String(day).padStart(2, '0')}T00:00:00.000Z`,
	author,
	reactions: [],
	...(tags ? { tags } : {}),
});
const blogs = [
	blog('s1', 'プロセカ日記その1', 1, authors.piri, ['プロセカ']),
	blog('s2', 'プロセカ日記その2', 2, authors.piri, ['プロセカ', '日記']),
	blog('s3', 'プロセカ日記その3', 3, authors.piri, ['プロセカ']),
	blog('n1', 'Nagi開発メモ', 4, authors.sui, ['Nagi']),
	blog('none', 'タグの無い記事', 5, authors.sui, []),
	blog('p4', 'ぴりの雑記', 6, authors.piri, ['雑記']),
	blog('intro', 'ひろの自己紹介', 7, authors.hiro, []),
];

async function mock(page: Page) {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop();
		if (method === 'com.suibari.nagi.listIndexableBlogs')
			return route.fulfill({ json: { hasMore: false, items: blogs } });
		if (method === 'com.atproto.repo.getRecord')
			return route.fulfill({ status: 404, json: { error: 'RecordNotFound' } });
		if (method === 'com.suibari.nagi.getThread') {
			const uri = url.searchParams.get('uri') ?? '';
			const found = blogs.find((item) => item.uri === uri);
			if (!found) return route.fulfill({ status: 404, json: { error: 'NotFound' } });
			return route.fulfill({
				json: {
					thread: {
						post: { ...found, cid, article: true, isBot: false, isAffirmation: false },
						replies: [],
					},
				},
			});
		}
		return route.fulfill({ json: { items: [], uris: [], cards: [], drafts: [], folders: [] } });
	});
}

const noOverflow = (page: Page) =>
	page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('blog list shows auto shelves, author chips and two columns (BLOG-08)', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await mock(page);
	await page.goto('/blog');

	const shelves = page.locator('.blog-shelves');
	await expect(shelves.getByRole('heading', { name: '#プロセカ' })).toBeVisible();
	await expect(shelves.locator('.blog-shelf')).toHaveCount(1);
	await expect(shelves.locator('.blog-shelf-header')).toContainText('3件');
	await expect(page.locator('.sidebar-right')).toHaveCount(0);
	await expect(page.getByText('タグの無い記事')).toHaveCount(0);
	await expect(page.getByText('ひろの自己紹介')).toHaveCount(0);

	const list = page.locator('.blog-list');
	const cards = list.locator('.blog-card');
	await expect(cards).toHaveCount(5);
	const [first, second] = await Promise.all([
		cards.nth(0).boundingBox(),
		cards.nth(1).boundingBox(),
	]);
	expect(first && second && Math.abs(first.y - second.y)).toBeLessThan(2);
	expect(first && second && second.x - first.x).toBeGreaterThan(100);
	// アバターがある著者だけアバターを出す。
	await expect(list.locator('[data-post-uri$="/s3"] .avatar img')).toHaveCount(1);
	await expect(list.locator('[data-post-uri$="/n1"] .avatar')).toHaveCount(0);

	const chips = page.locator('.blog-authors');
	await expect(chips.locator('.blog-filter-label')).toHaveText('著者');
	await expect(page.getByRole('navigation', { name: '著者' })).toBeVisible();
	// 記事がすべてタグなしの著者も並び、件数はタグなしを含む全記事。
	await expect(chips.locator('.blog-author-chip')).toHaveCount(3);
	await expect(chips.getByRole('link', { name: /すい/ })).toContainText('2件');
	await chips.getByRole('link', { name: /ひろ/ }).click();
	await expect(page).toHaveURL(/\/blog\?author=did%3Aplc%3Ashelf-hiro$/);
	await expect(cards).toHaveCount(1);
	await expect(cards.first()).toContainText('ひろの自己紹介');
	await chips.getByRole('link', { name: 'すべて' }).click();
	await expect(page).toHaveURL(/\/blog$/);
	const shelfItems = shelves.locator('.blog-shelf-items .blog-card');
	const shelfBefore = await shelfItems.allTextContents();
	await chips.getByRole('link', { name: /ぴり/ }).click();
	await expect(page).toHaveURL(/\/blog\?author=did%3Aplc%3Ashelf-piri$/);
	await expect(cards).toHaveCount(4);
	// 絞り込みは新着一覧だけに効き、棚と並びはそのまま残る。
	await expect(shelves.locator('.blog-shelf')).toHaveCount(1);
	expect(await shelfItems.allTextContents()).toEqual(shelfBefore);
	await expect(chips.locator('.blog-author-chip')).toHaveCount(3);
	await expect(page.getByRole('heading', { name: '新着' })).toBeVisible();
	await expect(chips.getByRole('link', { name: /ぴり/ })).toHaveAttribute('aria-current', 'true');

	const tags = page.locator('.blog-tag-filter');
	await tags.locator('summary').click();
	await tags.getByRole('link', { name: /#日記/ }).click();
	await expect(page).toHaveURL(/tag=%E6%97%A5%E8%A8%98/);
	await expect(page).toHaveURL(/author=did%3Aplc%3Ashelf-piri/);
	await expect(cards).toHaveCount(1);
	await expect(tags).toHaveAttribute('open', '');
	expect(await shelfItems.allTextContents()).toEqual(shelfBefore);
	expect(await noOverflow(page)).toBeLessThanOrEqual(0);
});

test('switching filters in the list keeps the scroll position (BLOG-08)', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await mock(page);
	await page.goto('/blog');
	const chips = page.locator('.blog-authors');
	await chips.scrollIntoViewIfNeeded();
	await page.evaluate(() => window.scrollBy(0, 40));
	const before = await page.evaluate(() => window.scrollY);
	expect(before).toBeGreaterThan(0);
	await chips.getByRole('link', { name: /ぴり/ }).click();
	await expect(page).toHaveURL(/author=did%3Aplc%3Ashelf-piri/);
	await expect(page.locator('.blog-list .blog-card')).toHaveCount(4);
	expect(Math.abs((await page.evaluate(() => window.scrollY)) - before)).toBeLessThan(2);

	// 棚の「もっと見る」は、絞り込んだ結果の「新着」の見出しを開く。
	await page.locator('.blog-shelf-more').first().click();
	await expect(page).toHaveURL(/\/blog\?tag=%E3%83%97%E3%83%AD%E3%82%BB%E3%82%AB#blog-latest$/);
	await expect(page.locator('.blog-list .blog-card')).toHaveCount(3);
	await expect(page.locator('.blog-shelves')).toBeVisible();
	const heading = await page.locator('#blog-latest').boundingBox();
	expect(heading && heading.y).toBeGreaterThanOrEqual(0);
	expect(heading && heading.y).toBeLessThan(200);
});

test('article end links to neighbours in the same tag and the same author (BLOG-08)', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	await mock(page);
	await page.goto('/blog');
	await page.locator('.blog-list [data-post-uri$="/s2"] .blog-card-main').click();
	await expect(page.getByRole('heading', { level: 1, name: 'プロセカ日記その2' })).toBeVisible();

	const related = page.getByRole('navigation', { name: '関連する記事' });
	await expect(related.locator('.blog-pager-link.previous')).toContainText('プロセカ日記その1');
	await expect(related.locator('.blog-pager-link.next')).toContainText('プロセカ日記その3');
	const sameAuthor = related.locator('.blog-related-group', {
		has: page.getByRole('heading', { name: 'ぴり の記事' }),
	});
	// 前後に出した記事は繰り返さない。
	await expect(sameAuthor.getByRole('listitem')).toHaveText([/ぴりの雑記/]);
	await expect(page.locator('.blog-tags a', { hasText: '#プロセカ' })).toHaveAttribute(
		'href',
		'/blog?tag=%E3%83%97%E3%83%AD%E3%82%BB%E3%82%AB#blog-latest',
	);
});

test('blog list uses one column on a phone', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	await mock(page);
	await page.goto('/blog');
	const cards = page.locator('.blog-list .blog-card');
	await expect(cards).toHaveCount(5);
	const [first, second] = await Promise.all([
		cards.nth(0).boundingBox(),
		cards.nth(1).boundingBox(),
	]);
	expect(first && second && second.y - first.y).toBeGreaterThan(50);
	expect(await noOverflow(page)).toBeLessThanOrEqual(0);
});
