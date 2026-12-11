import { expect, test, type Page } from '@playwright/test';

const A = 'did:plc:account-a';
/** 以前の形式（読んだ範囲）。新しい形式が無い端末では、ここから最新の既読の1点を引き継ぐ。 */
const rangesKey = `nagi.feed-read-state.home.v3.${encodeURIComponent(A)}`;
const pointKey = `nagi.feed-read-state.home.v4.${encodeURIComponent(A)}`;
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
/** newest から oldest まで（新しい順）を10件ずつのページに分ける。 */
const pagesOf = (newest: number, oldest: number) => {
	const all = Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
	const chunks = [];
	for (let i = 0; i < all.length; i += 10) chunks.push(all.slice(i, i + 10));
	return chunks;
};

async function open(page: Page, ranges: ReturnType<typeof range>[], posts: number[][]) {
	await page.addInitScript(
		({ key, ranges }) => {
			if (sessionStorage.getItem('seeded')) return;
			sessionStorage.setItem('seeded', '1');
			localStorage.setItem('nagi-locale', 'ja');
			localStorage.setItem(key, JSON.stringify({ initialized: true, ranges }));
		},
		{ key: rangesKey, ranges },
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
async function reload(page: Page) {
	await page.reload();
	await expect(page.locator('.thread-unit').first()).toBeVisible({ timeout: 20_000 });
}
const card = (page: Page, n: number) => page.locator('.thread-unit', { hasText: `投稿${n}番` });
const continueButton = (page: Page) => page.getByRole('button', { name: '前回の続きへ' });
const dividers = (page: Page) => page.getByRole('separator', { name: 'ここまで読んだ' });
/** 保存された最新の既読の1点（投稿の番号）。まだ書いていなければ引き継ぐ前の形式から読む。 */
const readPoint = (page: Page) =>
	page.evaluate(
		({ pointKey, rangesKey }) => {
			const stored = localStorage.getItem(pointKey);
			const seen = stored
				? JSON.parse(stored).seen
				: JSON.parse(localStorage.getItem(rangesKey) ?? '{}').ranges?.[0]?.newest;
			return seen ? Number(String(seen.uri).split('/').pop()) : undefined;
		},
		{ pointKey, rangesKey },
	);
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
async function expectDividerBetween(page: Page, newer: number, older: number) {
	await expect(dividers(page)).toHaveCount(1);
	const list = await order(page);
	expect(list.indexOf('divider')).toBe(list.indexOf(String(newer)) + 1);
	expect(list.indexOf('divider')).toBe(list.indexOf(String(older)) - 1);
}
/** 今の位置から上へ読みながら、フィードの先頭まで戻る。 */
async function readUpToTop(page: Page) {
	const viewport = page.viewportSize()!;
	await page.mouse.move(viewport.width / 2, viewport.height / 2);
	for (let i = 0; i < 80 && (await page.evaluate(() => scrollY)) > 0; i++) {
		await page.mouse.wheel(0, -200);
		await page.waitForTimeout(80);
	}
}

test('shows where the new posts end, with no continue button once it is in view', async ({
	page,
}) => {
	// 前回は 20 まで読み終えている。境目の下の 20 まで1画面に収まる。
	await page.setViewportSize({ width: 1280, height: 1200 });
	// 境目が最初から見えているときは、ボタンを一瞬も出さない。
	await page.addInitScript(() => {
		new MutationObserver(() => {
			if (document.querySelector('.feed-continue')) document.documentElement.dataset.flashed = '1';
		}).observe(document, { childList: true, subtree: true });
	});
	await open(page, [range(20, null)], [[24, 23, 22, 21, 20, 19, 18]]);
	await expect(card(page, 20)).toBeInViewport();
	await expectDividerBetween(page, 21, 20);
	// フィードのカードには未読の線を出さない。
	for (const n of [21, 20]) await expect(card(page, n)).toHaveCSS('box-shadow', 'none');
	await expect(continueButton(page)).toHaveCount(0);
	expect(await page.evaluate(() => document.documentElement.dataset.flashed)).toBeUndefined();
});

test('jumps back to where the new posts end, loading more pages', async ({ page }) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 800, height: 700 });
	// 前回は 10 まで読んだ。44〜11 が新着で、境目は4ページ目にある。
	await open(page, [range(10, null)], pagesOf(44, 5));
	await continueButton(page).click();
	await expect(continueButton(page)).toHaveCount(0);
	await expect(dividers(page)).toBeInViewport();
	await expectDividerBetween(page, 11, 10);
	// 境目からつながって見えた分だけ進み、飛び越えた新着は読んだことにしない。
	const point = (await readPoint(page))!;
	expect(point).toBeGreaterThanOrEqual(11);
	expect(point).toBeLessThan(30);
});

test('does not count cards added by a refresh above the reader as read', async ({ page }) => {
	let newer = false;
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
	expect(await readPoint(page)).toBe(20);
});

test('keeps a single divider between the new posts and the newest read, ignoring older unread', async ({
	page,
}) => {
	// 以前の形式で、30〜26 と 20 以前を読んだ端末。最新の既読は 30 で、その後 34〜31 が届いた。
	// 25〜21 は境目より下の古い未読で、別に案内しない。
	await open(
		page,
		[range(30, 26), range(20, null)],
		[[34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18]],
	);
	await expectDividerBetween(page, 31, 30);
});

// issue #363 の再現（最新の既読の1点のモデル）。
test('#363-1: reading the new posts through leaves no continue button after a reload', async ({
	page,
}) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 800, height: 700 });
	// 以前の形式で読み残しを持つ端末。最新の既読は 40 で、その後 44〜41 が届いた。
	await open(page, [range(40, 26), range(10, null)], pagesOf(44, 5));
	// 新着の 44〜41 が画面に入り、新着を読み切った。
	await page.setViewportSize({ width: 800, height: 900 });
	await expect(card(page, 41)).toBeInViewport();
	await page.waitForTimeout(300);
	await reload(page);
	await expect(card(page, 44)).toBeInViewport();
	await expect(dividers(page)).toHaveCount(0);
	await expect(continueButton(page)).toHaveCount(0);
});

test('#363-1: jumping to the boundary and reading up leaves no continue button after a reload', async ({
	page,
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 800, height: 700 });
	// 前回は 20 まで読んだ。44〜21 が新着で、1画面より長い。
	await open(page, [range(20, null)], pagesOf(44, 5));
	await continueButton(page).click();
	await expect(continueButton(page)).toHaveCount(0);
	await readUpToTop(page);
	await expect(card(page, 44)).toBeInViewport();
	await reload(page);
	await expect(card(page, 44)).toBeInViewport();
	await expect(dividers(page)).toHaveCount(0);
	await expect(continueButton(page)).toHaveCount(0);
	expect(await readPoint(page)).toBe(44);
});

test('glancing at the top without reaching the boundary keeps it for next time', async ({
	page,
}) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 800, height: 700 });
	await open(page, [range(20, null)], pagesOf(44, 5));
	await expect(card(page, 44)).toBeInViewport();
	await reload(page);
	await expect(continueButton(page)).toBeVisible();
	await continueButton(page).click();
	await expectDividerBetween(page, 21, 20);
});

for (const viewport of [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 375, height: 700 },
]) {
	test(`#363-2: lands with the divider low on the screen, the oldest new post just above (${viewport.name})`, async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize(viewport);
		await open(page, [range(20, null)], pagesOf(44, 5));
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		await expectDividerBetween(page, 21, 20);
		await expect(card(page, 21)).toBeInViewport();
		// 線は見えている範囲の下の方にあり、固定ヘッダーにも下のナビにも隠れない。
		const placed = await page.evaluate(() => {
			const divider = document.querySelector('.feed-read-divider')!.getBoundingClientRect();
			const covered = (selector: string) =>
				Array.from(document.querySelectorAll<HTMLElement>(selector))
					.map((node) => node.getBoundingClientRect())
					.filter((rect) => rect.height > 0);
			const top = Math.max(0, ...covered('.mobile-top, .feed-tabs').map((rect) => rect.bottom));
			const bottom = Math.min(innerHeight, ...covered('.mobile-nav').map((rect) => rect.top));
			return { top: divider.top, bottom: divider.bottom, visibleTop: top, visibleBottom: bottom };
		});
		const height = placed.visibleBottom - placed.visibleTop;
		expect(placed.top).toBeGreaterThan(placed.visibleTop + height * 0.6);
		expect(placed.bottom).toBeLessThan(placed.visibleBottom);
	});
}
