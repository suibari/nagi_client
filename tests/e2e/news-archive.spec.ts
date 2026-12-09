import { expect, test, type Page } from '@playwright/test';

const news = (key: string, createdAt: string, extra: Record<string, unknown> = {}) => ({
	uri: `at://did:plc:news/com.suibari.nagi.news/${key}`,
	cid: key,
	articleId: key,
	url: `https://example.com/${key}`,
	title: `ニュース${key}`,
	sourceName: `出典${key}`,
	image: `https://example.com/${key}.jpg`,
	botComment: 'とても明るいニュースだね！'.repeat(12),
	lang: 'ja',
	createdAt,
	indexedAt: createdAt,
	publishedAt: createdAt,
	reactions: [],
	...extra,
});

/** 今日(JST)の 00:02 から6時間ごとの公開を、days 日分さかのぼって作る。 */
function batches(days: number) {
	const now = new Date();
	const jstToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(now);
	const start = Date.parse(`${jstToday}T00:02:00+09:00`);
	const items = [];
	for (let slot = 0; slot < days * 4; slot++) {
		const at = new Date(start - slot * 6 * 3600_000).toISOString();
		if (Date.parse(at) > now.getTime()) continue;
		for (let i = 0; i < 5; i++)
			items.push(news(`s${slot}i${i}`, at, { talkScore: slot === 0 && i === 3 ? 5 : 2 }));
	}
	return { jstToday, items };
}

async function mock(
	page: Page,
	opts: {
		byDay?: (url: URL) => object | undefined;
		edit?: (items: ReturnType<typeof news>[]) => void;
	} = {},
) {
	const { jstToday, items } = batches(3);
	opts.edit?.(items);
	const byDayCalls: URL[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		if (url.pathname.endsWith('getPositiveNews')) {
			const offset = Number(url.searchParams.get('cursor') ?? 0);
			const pageItems = items.slice(offset, offset + 20);
			const more = offset + 20 < items.length;
			return route.fulfill({
				json: { items: pageItems, hasMore: more, cursor: more ? String(offset + 20) : undefined },
			});
		}
		if (url.pathname.endsWith('getNewsByDay')) {
			byDayCalls.push(url);
			const body = opts.byDay?.(url);
			return body ? route.fulfill({ json: body }) : route.fulfill({ status: 500, json: {} });
		}
		return route.fulfill({ json: {} });
	});
	return { jstToday, items, byDayCalls };
}

const shift = (day: string, days: number) => {
	const [y, m, d] = day.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

test('news list shows compact cards, today pick, and leads to older days (NEWS-01, NEWS-09)', async ({
	page,
}) => {
	const { jstToday, byDayCalls } = await mock(page, {
		byDay: (url) => ({
			items: [
				news(
					`old-${url.searchParams.get('category') ?? 'all'}`,
					`${url.searchParams.get('date')}T03:00:00Z`,
				),
			],
		}),
	});
	await page.route('https://example.com/*.jpg', (route) =>
		route.fulfill({ path: 'tests/e2e/fixtures/thumbnail.jpg', contentType: 'image/jpeg' }),
	);
	await page.goto('/news');
	// 「おすすめ」タブは無い。
	await expect(page.getByRole('tab', { name: 'すべて' })).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole('tab', { name: 'おすすめ' })).toHaveCount(0);

	// 今日のおすすめは今日の公開分で talkScore が最も高い1件。
	const pick = page.locator('.news-today');
	await expect(pick.getByRole('heading', { name: /今日のおすすめ/ })).toBeVisible();
	await expect(pick.locator('h3')).toHaveText('ニュースs0i3');
	// おすすめ枠だけサムネイルを出し、飛び先は詳細ページ（↗なし）。
	const pickImage = pick.locator('.news-image');
	await expect(pickImage).toBeVisible();
	await expect(pickImage).toHaveAttribute('href', '/news/s0i3');
	await expect(pickImage).not.toHaveAttribute('target', /.*/);
	await expect(pickImage).not.toContainText('↗');
	await expect(pickImage.locator('img')).toHaveAttribute('src', 'https://example.com/s0i3.jpg');

	// 小型カード：サムネイル・保存・共有なし、コメントは2行で省略、出典に↗。
	const card = page.locator('.news-feed > .news-card').first();
	await expect(card.locator('.news-image')).toHaveCount(0);
	await expect(page.locator('.news-feed > .news-card .news-image')).toHaveCount(0);
	await expect(card.getByRole('button', { name: '共有' })).toHaveCount(0);
	await expect(card.getByRole('button', { name: /コメント/ })).toBeVisible();
	await expect(card.locator('.news-source')).toContainText('↗');
	const clamp = await card
		.locator('.news-bot-line')
		.evaluate((el) => getComputedStyle(el).webkitLineClamp);
	expect(clamp).toBe('2');

	// 日付見出しは JST の日付別ページへのリンク。
	await expect(page.locator('.news-date a').first()).toHaveAttribute(
		'href',
		`/news/day/${jstToday}`,
	);

	// 末尾まで読むと、それより前の日へのリンクが出る。
	for (let i = 0; i < 12; i++) {
		await page.mouse.wheel(0, 4000);
		await page.waitForTimeout(200);
	}
	const older = page.locator('.news-older');
	await expect(older).toBeVisible();
	await expect(older).toHaveAttribute('href', `/news/day/${shift(jstToday, -4)}`);
	await older.click();
	await expect(page).toHaveURL(new RegExp(`/news/day/${shift(jstToday, -4)}$`));
	await expect(page.getByRole('heading', { level: 1 })).toContainText('のニュース');
	await expect(page.locator('.news-card h3')).toHaveText('ニュースold-all');
	await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

	// カテゴリを選んで前日へ移ってもカテゴリを保つ。
	await page.getByRole('tab', { name: '動物' }).click();
	await expect(page).toHaveURL(/category=animals/);
	await expect(page.locator('.news-card h3')).toHaveText('ニュースold-animals');
	await page.getByRole('link', { name: '前の日' }).click();
	await expect(page).toHaveURL(new RegExp(`/news/day/${shift(jstToday, -5)}\\?category=animals$`));
	await expect(page.locator('.news-card h3')).toHaveText('ニュースold-animals');
	const last = byDayCalls.at(-1)!;
	expect(last.searchParams.get('date')).toBe(shift(jstToday, -5));
	expect(last.searchParams.get('category')).toBe('animals');
	expect(last.searchParams.get('lang')).toBe('ja');
});

test('today pick falls back to text only without a usable image (NEWS-11)', async ({ page }) => {
	await mock(page, {
		edit: (items) => {
			const pick = items.find((item) => item.cid === 's0i3')!;
			delete (pick as { image?: string }).image;
		},
	});
	await page.goto('/news');
	const pick = page.locator('.news-today');
	await expect(pick.locator('h3')).toHaveText('ニュースs0i3', { timeout: 30_000 });
	await expect(pick.locator('.news-image')).toHaveCount(0);
});

test('today pick hides the thumbnail when the image fails to load (NEWS-11)', async ({ page }) => {
	await mock(page);
	await page.route('https://example.com/*.jpg', (route) => route.fulfill({ status: 404 }));
	await page.goto('/news');
	const pick = page.locator('.news-today');
	await expect(pick.locator('h3')).toHaveText('ニュースs0i3', { timeout: 30_000 });
	await expect(pick.locator('.news-image')).toHaveCount(0);
	await expect(pick.getByRole('button', { name: /コメント/ })).toBeVisible();
});

test('category tab headings lead to the category day page (NEWS-01)', async ({ page }) => {
	await mock(page);
	await page.route('**/xrpc/com.suibari.nagi.searchNews**', (route) =>
		route.fulfill({ json: { items: [news('cat', '2026-12-01T03:00:00Z')], hasMore: false } }),
	);
	await page.goto('/news');
	await expect(page.locator('.news-today')).toBeVisible({ timeout: 30_000 });
	await page.getByRole('tab', { name: 'グルメ' }).click();
	await expect(page.locator('.news-date a')).toHaveAttribute(
		'href',
		'/news/day/2026-12-01?category=food',
	);
	await expect(page.locator('.news-older')).toHaveAttribute(
		'href',
		'/news/day/2026-11-30?category=food',
	);
	await expect(page.locator('.news-today')).toHaveCount(0);
});

test('day page does not advance the read position and handles today, empty and errors (NEWS-02, NEWS-09)', async ({
	page,
}) => {
	let fail = true;
	const { jstToday } = await mock(page, { byDay: () => (fail ? undefined : { items: [] }) });
	await page.goto(`/news/day/${jstToday}`);
	await expect(page.getByRole('alert')).toBeVisible({ timeout: 30_000 });
	await expect(page.getByRole('link', { name: '次の日' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: '前の日' })).toBeVisible();
	fail = false;
	await page.getByRole('button', { name: 'もう一度' }).click();
	await expect(page.getByText('この日のニュースはありません。')).toBeVisible();
	const stored = await page.evaluate(() => localStorage.getItem('nagi.news-read-state.v1.guest'));
	expect(stored?.includes('s0i0') ?? false).toBe(false);

	await page.goto(`/news/day/${shift(jstToday, 1)}`);
	await expect(page.getByText('この日付のニュースは表示できません。')).toBeVisible({
		timeout: 30_000,
	});
});

test('detail page has the thumbnail with an external mark and day navigation (NEWS-10)', async ({
	page,
}) => {
	const item = news('detail', '2026-12-05T03:00:00Z');
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', (route) => {
		const url = route.request().url();
		if (url.includes('getNewsItem')) return route.fulfill({ json: { news: item } });
		if (url.includes('getNewsQuotes'))
			return route.fulfill({ json: { items: [], hasMore: false } });
		if (url.includes('getSimilarNews')) return route.fulfill({ json: { items: [] } });
		return route.fulfill({ json: {} });
	});
	await page.route('https://example.com/*.jpg', (route) =>
		route.fulfill({ path: 'tests/e2e/fixtures/thumbnail.jpg', contentType: 'image/jpeg' }),
	);
	await page.goto('/news/detail');
	const image = page.locator('.news-image');
	await expect(image).toBeVisible({ timeout: 30_000 });
	await expect(image).toHaveAttribute('target', '_blank');
	await expect(image).toContainText('↗');
	await expect(page.getByRole('button', { name: '共有' })).toBeVisible();
	await expect(page.getByRole('link', { name: '前の日' })).toHaveAttribute(
		'href',
		'/news/day/2026-12-04',
	);
	await expect(page.getByRole('link', { name: '次の日' })).toHaveAttribute(
		'href',
		'/news/day/2026-12-06',
	);
	await expect(page.getByRole('link', { name: /12月5日.*のニュース/ })).toHaveAttribute(
		'href',
		'/news/day/2026-12-05',
	);
});
