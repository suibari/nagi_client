import { expect, test, type Page } from '@playwright/test';

// ニュースの入口の出し分け（UI-09・NEWS-01・NEWS-13）。
const NOTE =
	"News from Japan, translated by Bot-tan — a small window into everyday life in Japan. Linked articles are in Japanese.";
const news = {
	uri: 'at://did:plc:newsbot/com.suibari.nagi.news/entrance',
	cid: 'news-cid',
	articleId: 'entrance',
	url: 'https://example.com/article',
	title: '水族館でペンギンの赤ちゃんが公開',
	botComment: 'かわいいね！',
	lang: 'ja',
	createdAt: '2026-12-14T00:00:00Z',
	indexedAt: '2026-12-14T00:00:00Z',
	reactions: [],
};

/** getPositiveNews に届いた lang を記録する。 */
async function mock(page: Page, locale: 'ja' | 'en') {
	const requested: (string | null)[] = [];
	await page.addInitScript((value) => {
		if (!localStorage.getItem('nagi-locale')) localStorage.setItem('nagi-locale', value);
	}, locale);
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: { cards: [], drafts: [], folders: [], items: [], records: [], uris: [] },
		}),
	);
	await page.route('**/xrpc/com.suibari.nagi.getNewsItem?*', (route) =>
		route.fulfill({ json: { news } }),
	);
	await page.route('**/xrpc/com.suibari.nagi.getPositiveNews?*', (route) => {
		requested.push(new URL(route.request().url()).searchParams.get('lang'));
		return route.fulfill({ json: { items: [news], hasMore: false } });
	});
	return requested;
}

test.describe('PC', () => {
	test.use({ viewport: { width: 1280, height: 900 } });

	test('日本語では右ペインにニュースを出し、英語へ変えると消して取得も止める', async ({ page }) => {
		await page.clock.install();
		const requested = await mock(page, 'ja');
		await page.goto('/settings');
		const right = page.locator('.sidebar-right');
		await expect(right).toContainText(news.title);
		expect(requested.length).toBeGreaterThan(0);
		expect(new Set(requested)).toEqual(new Set(['ja']));

		await page.evaluate(() => localStorage.setItem('nagi-locale', 'en'));
		requested.length = 0;
		await page.reload();
		await expect(right.getByRole('link', { name: 'Terms' })).toBeVisible();
		// 取り直しの間隔（10分）をまたいでも取得しない。
		await page.clock.runFor(11 * 60_000);
		await expect(right).not.toContainText(news.title);
		expect(requested).toEqual([]);
	});

	test('英語の左メニューと「More」にニュースを出さない', async ({ page }) => {
		await mock(page, 'en');
		await page.goto('/feed');
		const left = page.locator('.sidebar-left');
		const radio = page.locator('[role="menuitem"][href="/radio"]');
		await expect(async () => {
			if (!(await radio.isVisible())) await left.locator('.side-nav-more button').press('Enter');
			await expect(radio).toBeVisible({ timeout: 500 });
		}).toPass();
		await expect(left.locator('a[href="/news"]')).toHaveCount(0);
	});

	test('英語の一覧と記事ページにだけ断り文を出す', async ({ page }) => {
		await mock(page, 'en');
		for (const path of ['/news', '/news/entrance']) {
			await page.goto(path);
			await expect(page.locator('main')).toContainText(news.title);
			await expect(page.getByText(NOTE, { exact: true })).toBeVisible();
		}
	});

	test('日本語の一覧と記事ページには断り文を出さない', async ({ page }) => {
		await mock(page, 'ja');
		for (const path of ['/news', '/news/entrance']) {
			await page.goto(path);
			await expect(page.locator('main')).toContainText(news.title);
			await expect(page.locator('.news-language-note')).toHaveCount(0);
		}
	});
});

test.describe('スマホ', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	for (const locale of ['ja', 'en'] as const)
		test(`ボトムシートのニュース（${locale}）`, async ({ page }) => {
			await mock(page, locale);
			await page.goto('/feed');
			const sheet = page.locator('#mobile-menu-sheet');
			await expect(async () => {
				if (!(await sheet.isVisible())) await page.locator('.mobile-nav button').click();
				await expect(sheet).toBeVisible({ timeout: 500 });
			}).toPass();
			const hrefs = await sheet
				.locator('nav a')
				.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
			const from = hrefs.indexOf('/emoji') + 1;
			const space = 'https://nagi-space.suibari.com/';
			expect(hrefs.slice(from, hrefs.indexOf('/radio') + 1)).toEqual(
				locale === 'ja' ? ['/news', space, '/radio'] : [space, '/radio'],
			);
			expect(hrefs.includes('/news')).toBe(locale === 'ja');
		});
});
