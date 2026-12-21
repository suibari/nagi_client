import { expect, test, type Page, type Route } from '@playwright/test';
import { expectNoStatusLink, expectStatusLink } from './fixtures/service-status';

// UI-27・FEED-32: 稼働状況への導線と、フィードを読み込めないときの表示。
const NAGI =
	'投稿を読み込めませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。';
const LIMITED =
	'短い時間にアクセスが続いたため、一時的に制限しています。少し待ってからもう一度お試しください。';

const item = (n: number) => ({
	uri: `at://did:plc:other/com.suibari.nagi.post/${n}`,
	cid: `cid-${n}`,
	author: { did: 'did:plc:other', handle: 'other.example', displayName: 'ほかの人' },
	text: `投稿${n}`,
	createdAt: '2026-12-20T00:00:00Z',
	indexedAt: '2026-12-20T00:00:00Z',
	reactions: [],
	isBot: false,
	isAffirmation: false,
});

async function setup(
	page: Page,
	locale: 'ja' | 'en',
	timeline: (route: Route, cursor: string | null) => Promise<void> = (route) =>
		route.fulfill({ json: { items: [], hasMore: false } }),
) {
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		if (url.pathname.endsWith('com.suibari.nagi.getTimeline'))
			return timeline(route, url.searchParams.get('cursor'));
		return route.fulfill({ json: { items: [], actors: [], hasMore: false } });
	});
}

for (const locale of ['ja', 'en'] as const) {
	test(`フッター3か所から稼働状況を開ける（${locale}）`, async ({ page }) => {
		await setup(page, locale);
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto('/feed?tab=global');
		await expectStatusLink(page.locator('.side-footer-links'), 'footer', locale);
		// 右サイドバーは1180px未満で消える。
		await page.setViewportSize({ width: 1179, height: 800 });
		await expect(page.locator('.side-footer-links')).toBeHidden();
		await page.setViewportSize({ width: 1180, height: 800 });
		await expect(page.locator('.side-footer-links')).toBeVisible();

		for (const [path, footer] of [
			['/about', '.about-footer .legal-links'],
			['/', '.landing-footer .legal-links'],
		]) {
			await page.goto(path);
			await expectStatusLink(page.locator(footer), 'footer', locale);
			for (const width of [320, 375, 600, 1280]) {
				await page.setViewportSize({ width, height: 800 });
				const fits = await page.locator(footer).evaluate((node) =>
					[...node.children].every((child) => {
						const rect = child.getBoundingClientRect();
						return rect.left >= 0 && rect.right <= document.documentElement.clientWidth;
					}),
				);
				expect(fits, `${path} ${width}px`).toBe(true);
			}
		}
	});
}

test('初回の読み込みでNagiに接続できなければ、名指ししてリンクを出し、やり直せる', async ({
	page,
}) => {
	let down = true;
	await setup(page, 'ja', (route) =>
		down
			? route.abort('connectionrefused')
			: route.fulfill({ json: { items: [item(1)], hasMore: false } }),
	);
	await page.goto('/feed?tab=global');
	const state = page.locator('.timeline .state.error');
	await expect(state.getByRole('alert')).toHaveText(NAGI);
	await expectStatusLink(state);
	down = false;
	await state.getByRole('button', { name: 'もう一度' }).click();
	await expect(page.getByText('投稿1')).toBeVisible();
	await expect(state).toHaveCount(0);
});

test('無限スクロールの失敗でも、読み込み済みの投稿を残して同じ案内を出す', async ({ page }) => {
	await setup(page, 'ja', (route, cursor) =>
		cursor
			? route.fulfill({ status: 503, json: { error: 'Unavailable', message: 'raw' } })
			: route.fulfill({ json: { items: [item(1)], hasMore: true, cursor: 'next' } }),
	);
	await page.goto('/feed?tab=global');
	const failure = page.locator('.infinite-scroll-error');
	await expect(failure.getByRole('alert')).toHaveText(NAGI);
	await expectStatusLink(failure);
	await expect(page.getByText('投稿1')).toBeVisible();
});

test('回数制限の案内は上書きせず、リンクも出さない', async ({ page }) => {
	await setup(page, 'ja', (route) =>
		route.fulfill({
			status: 429,
			json: { error: 'RateLimitExceeded', message: 'Too many', retryAfterSeconds: 3_600 },
		}),
	);
	await page.goto('/feed?tab=global');
	const state = page.locator('.timeline .state.error');
	await expect(state.getByRole('alert')).toHaveText(LIMITED);
	await expectNoStatusLink(state);
});

test('英語でも、フィードの失敗から英語版を開ける', async ({ page }) => {
	await setup(page, 'en', (route) => route.abort('connectionrefused'));
	await page.goto('/feed?tab=global');
	await expectStatusLink(page.locator('.timeline .state.error'), 'failure', 'en');
});
