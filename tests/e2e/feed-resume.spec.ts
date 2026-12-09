import { expect, test, type Page } from '@playwright/test';

const A = 'did:plc:account-a';
const key = `nagi.feed-read-state.home.v3.${encodeURIComponent(A)}`;
const at = (n: number) => new Date(Date.UTC(2026, 11, 8, 0, n)).toISOString();
const pos = (n: number) => ({
	indexedAt: at(n),
	uri: `at://did:plc:other/com.suibari.nagi.post/${n}`,
});
const item = (n: number) => ({
	uri: pos(n).uri,
	cid: `c${n}`,
	author: { did: 'did:plc:other', handle: 'other.example', displayName: 'ほかの人' },
	text: `投稿${n}番`,
	createdAt: at(n),
	indexedAt: at(n),
	reactions: [],
	isBot: false,
	isAffirmation: false,
});
const range = (newest: number, oldest: number | null) => ({
	newest: pos(newest),
	oldest: oldest === null ? null : pos(oldest),
});

async function open(page: Page, ranges: ReturnType<typeof range>[], posts: number[][]) {
	await page.addInitScript(
		({ key, ranges }) => {
			if (sessionStorage.getItem('seeded')) return;
			sessionStorage.setItem('seeded', '1');
			localStorage.setItem('nagi-locale', 'ja');
			localStorage.setItem(key, JSON.stringify({ initialized: true, ranges }));
		},
		{ key, ranges },
	);
	await page.route('**/xrpc/**', (route) => {
		const url = new URL(route.request().url());
		if (!url.pathname.endsWith('com.suibari.nagi.getHomeTimeline'))
			return route.fulfill({ json: {} });
		const index = Number(url.searchParams.get('cursor') ?? 0);
		return route.fulfill({
			json: {
				items: (posts[index] ?? []).map(item),
				cursor: index + 1 < posts.length ? String(index + 1) : undefined,
				hasMore: index + 1 < posts.length,
			},
		});
	});
	await page.goto('/dev/e2e/feed-read-scope');
	await expect(page.locator('.thread-unit').first()).toBeVisible({ timeout: 20_000 });
}
const card = (page: Page, n: number) => page.locator('.thread-unit', { hasText: `投稿${n}番` });
const readRanges = (page: Page) =>
	page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}').ranges, key);

test('shows where the new posts end, with no continue button after finishing', async ({ page }) => {
	// 前回は 20 まで読み終えている。
	await open(page, [range(20, null)], [[24, 23, 22, 21, 20, 19, 18]]);
	const divider = page.getByRole('separator', { name: 'ここまで読んだ' });
	await expect(divider).toHaveCount(1);
	// 区切り線は 21（未読）と 20（既読）の間にある。
	const order = await page
		.locator('.timeline > *')
		.evaluateAll((nodes) =>
			nodes.map((node) =>
				node.matches('.feed-read-divider')
					? 'divider'
					: (node.textContent ?? '').match(/投稿(\d+)番/)?.[1],
			),
		);
	expect(order.indexOf('divider')).toBe(order.indexOf('20') - 1);
	expect(order.indexOf('divider')).toBe(order.indexOf('21') + 1);
	// フィードのカードには未読の線を出さない。
	for (const n of [21, 20]) await expect(card(page, n)).toHaveCSS('box-shadow', 'none');
	await expect(page.getByRole('button', { name: '前回の続きへ' })).toHaveCount(0);
});

test('continues from where the reader stopped, loading more pages', async ({ page }) => {
	test.setTimeout(60_000);
	// 前回は 40〜26 だけ読んで閉じた。25〜11 が読み残し、10 以前は読んだ。続きは2ページ目にある。
	const all = Array.from({ length: 40 }, (_, i) => 44 - i);
	const chunks = [];
	for (let i = 0; i < all.length; i += 10) chunks.push(all.slice(i, i + 10));
	await open(page, [range(40, 26), range(10, null)], chunks);

	const button = page.getByRole('button', { name: '前回の続きへ' });
	await expect(button).toBeVisible();
	await button.click();
	// 飛び先は読み残しの最も古い 11 で、4ページ目にある（#363）。
	await expect(card(page, 11)).toBeInViewport();
	await expect(button).toHaveCount(0);
	// 区切り線は飛んだ先（11）の直後の1か所だけ（#355・#363）。
	await expect(page.getByRole('separator', { name: 'ここまで読んだ' })).toHaveCount(1);
	// 飛んだ先より上の読み残しは、まだ読んだことにしない。
	const ranges = await readRanges(page);
	const covers = (n: number) =>
		ranges.some(
			(r: ReturnType<typeof range>) =>
				r.newest.indexedAt >= at(n) && (!r.oldest || r.oldest.indexedAt <= at(n)),
		);
	expect(covers(11)).toBe(true);
	expect(covers(25)).toBe(false);
});

test('does not count cards added by a refresh above the reader as read', async ({ page }) => {
	let newer = false;
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await open(page, [range(20, null)], [[20, 19, 18, 17, 16, 15, 14, 13, 12, 11]]);
	await page.unroute('**/xrpc/**');
	await page.route('**/xrpc/**', (route) => {
		if (!route.request().url().includes('com.suibari.nagi.getHomeTimeline'))
			return route.fulfill({ json: {} });
		const items = (newer ? [22, 21] : []).concat([20, 19, 18, 17, 16, 15, 14, 13, 12, 11]);
		return route.fulfill({ json: { items: items.map(item), hasMore: false } });
	});
	await page.setViewportSize({ width: 800, height: 300 });
	await card(page, 11).scrollIntoViewIfNeeded();
	newer = true;
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await expect(card(page, 22)).toHaveCount(1, { timeout: 40_000 });
	await expect(card(page, 22)).not.toBeInViewport();
	const ranges = await readRanges(page);
	expect(ranges[0].newest.indexedAt).toBe(at(20));
});

// issue #355 の再現。
const order = (page: Page) =>
	page
		.locator('.timeline > *')
		.evaluateAll((nodes) =>
			nodes.map((node) =>
				node.matches('.feed-read-divider')
					? 'divider'
					: ((node.textContent ?? '').match(/投稿(\d+)番/)?.[1] ?? ''),
			),
		);

test('#355-2: shows a single divider when new posts arrived after stopping halfway', async ({
	page,
}) => {
	// 前回は新着 30〜21 のうち 30〜26 だけ読んで閉じた。その後 34〜31 が届いた。
	await open(
		page,
		[range(30, 26), range(20, null)],
		[[34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18]],
	);
	await expect(page.getByRole('button', { name: '前回の続きへ' })).toBeVisible();
	const divider = page.getByRole('separator', { name: 'ここまで読んだ' });
	await expect(divider).toHaveCount(1);
	// 線は読み残しの最も古い 21 と、前回読んだ 20 の間にある（#363）。
	const list = await order(page);
	expect(list.indexOf('divider')).toBe(list.indexOf('21') + 1);
	expect(list.indexOf('divider')).toBe(list.indexOf('20') - 1);
});

test('#355-1: shows the divider right where the continue button jumps to', async ({ page }) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 800, height: 700 });
	// 前回は 40〜26 だけ読んで閉じた。25〜11 の読み残しは1画面より長い。
	const all = Array.from({ length: 40 }, (_, i) => 44 - i);
	const chunks = [];
	for (let i = 0; i < all.length; i += 10) chunks.push(all.slice(i, i + 10));
	await open(page, [range(40, 26), range(10, null)], chunks);
	await page.getByRole('button', { name: '前回の続きへ' }).click();
	await expect(card(page, 11)).toBeInViewport();
	const divider = page.getByRole('separator', { name: 'ここまで読んだ' });
	await expect(divider).toHaveCount(1);
	await expect(divider).toBeInViewport();
	const list = await order(page);
	expect(list.indexOf('divider')).toBe(list.indexOf('11') + 1);
});

// issue #363 の再現。
const fortyPosts = () => {
	// 前回は 40〜26 だけ読んで閉じた。25〜11 が読み残し、10 以前は読んだ。その後 44〜41 が届いた。
	const all = Array.from({ length: 40 }, (_, i) => 44 - i);
	const chunks = [];
	for (let i = 0; i < all.length; i += 10) chunks.push(all.slice(i, i + 10));
	return chunks;
};
/** 区切り線と画面の見えている範囲（上の固定ヘッダーと下の固定ナビを除いた部分）。 */
const dividerPlacement = (page: Page) =>
	page.evaluate(() => {
		const divider = document.querySelector('.feed-read-divider')!.getBoundingClientRect();
		const covered = (selector: string) =>
			Array.from(document.querySelectorAll<HTMLElement>(selector))
				.map((node) => node.getBoundingClientRect())
				.filter((rect) => rect.height > 0);
		const top = Math.max(0, ...covered('.mobile-top, .feed-tabs').map((rect) => rect.bottom));
		const bottom = Math.min(innerHeight, ...covered('.mobile-nav').map((rect) => rect.top));
		return { top: divider.top, bottom: divider.bottom, visibleTop: top, visibleBottom: bottom };
	});

test('#363-1: reading up from where the continue button lands leaves nothing to continue', async ({
	page,
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 800, height: 700 });
	await open(page, [range(40, 26), range(10, null)], fortyPosts());
	const button = page.getByRole('button', { name: '前回の続きへ' });
	await button.click();
	await expect(button).toHaveCount(0);
	// 飛んだ先から上へ読みながら、先頭まで戻る。
	await page.mouse.move(400, 350);
	for (let i = 0; i < 60 && (await page.evaluate(() => scrollY)) > 0; i++) {
		await page.mouse.wheel(0, -200);
		await page.waitForTimeout(80);
	}
	await expect(card(page, 44)).toBeInViewport();
	await page.reload();
	await expect(page.locator('.thread-unit').first()).toBeVisible({ timeout: 20_000 });
	await expect(card(page, 44)).toBeInViewport();
	await expect(button).toHaveCount(0);
});

for (const viewport of [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 375, height: 700 },
]) {
	test(`#363-2: lands with the divider low on the screen, the oldest unread just above (${viewport.name})`, async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize(viewport);
		await open(page, [range(40, 26), range(10, null)], fortyPosts());
		await page.getByRole('button', { name: '前回の続きへ' }).click();
		const divider = page.getByRole('separator', { name: 'ここまで読んだ' });
		await expect(divider).toHaveCount(1);
		await expect(divider).toBeInViewport();
		// 線は読み残しの最も古い 11 と、前回読んだ 10 の間にある。
		const list = await order(page);
		expect(list.indexOf('divider')).toBe(list.indexOf('11') + 1);
		expect(list.indexOf('divider')).toBe(list.indexOf('10') - 1);
		await expect(card(page, 11)).toBeInViewport();
		// 線は見えている範囲の下の方にあり、固定ヘッダーにも下のナビにも隠れない。
		const placed = await dividerPlacement(page);
		const height = placed.visibleBottom - placed.visibleTop;
		expect(placed.top).toBeGreaterThan(placed.visibleTop + height * 0.6);
		expect(placed.bottom).toBeLessThan(placed.visibleBottom);
		// 飛んだ先より上の読み残し（25）は、まだ読んだことにしない。
		const ranges = await readRanges(page);
		const covers = (n: number) =>
			ranges.some(
				(r: ReturnType<typeof range>) =>
					r.newest.indexedAt >= at(n) && (!r.oldest || r.oldest.indexedAt <= at(n)),
			);
		expect(covers(11)).toBe(true);
		expect(covers(25)).toBe(false);
	});
}
