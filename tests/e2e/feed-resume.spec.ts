import { expect, test, type Page } from '@playwright/test';
import { expectStatusLink } from './fixtures/service-status';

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

/** 位置トークン（API-30）から投稿の番号を読む。 */
const numberFromToken = (token: string) => {
	const [, uri] = JSON.parse(atob(token.replace(/-/g, '+').replace(/_/g, '/'))) as string[];
	return Number(uri.split('/').pop());
};
const tokenOf = (n: number) =>
	btoa(JSON.stringify([pos(n).indexedAt, pos(n).uri]))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
type Mock = { since: number; failSince: boolean; delay?: number };
/**
 * ホームの AppView のモック。posts はページの区切り（新しい順）。cursor は「この番号より古い」で、
 * 区切りは posts のまま返す。since（API-30）には、位置より新しい10件を古い順に、位置以前を trailing 件返す。
 */
async function open(
	page: Page,
	ranges: ReturnType<typeof range>[],
	posts: number[][],
	mock: Mock = { since: 0, failSince: false },
) {
	await page.addInitScript(
		({ key, ranges }) => {
			if (sessionStorage.getItem('seeded')) return;
			sessionStorage.setItem('seeded', '1');
			localStorage.setItem('nagi-locale', 'ja');
			localStorage.setItem(key, JSON.stringify({ initialized: true, ranges }));
		},
		{ key: rangesKey, ranges },
	);
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		// グローバル（タブの切り替え先）は空にする。
		if (url.pathname.endsWith('com.suibari.nagi.getTimeline'))
			return route.fulfill({ json: { items: [] } });
		if (!url.pathname.endsWith('com.suibari.nagi.getHomeTimeline'))
			return route.fulfill({ json: {} });
		const all = posts.flat();
		const since = url.searchParams.get('since');
		if (since) {
			mock.since++;
			// 実際の通信の遅れ。待っているあいだに利用者がスクロールする場合を再現する。
			if (mock.delay) await new Promise((resolve) => setTimeout(resolve, mock.delay));
			if (mock.failSince) return route.fulfill({ status: 503, json: { error: 'unavailable' } });
			const anchor = numberFromToken(since);
			const newer = all.filter((n) => n > anchor).reverse();
			const older = all.filter((n) => n <= anchor);
			const trailing = Number(url.searchParams.get('trailing') ?? 0);
			const items = newer.slice(0, 10);
			const trail = older.slice(0, trailing);
			return route.fulfill({
				json: {
					items: items.map(item),
					newerCursor: newer.length > 10 ? tokenOf(items.at(-1)!) : undefined,
					hasNewer: newer.length > 10,
					trailing: trail.map(item),
					cursor: older.length > trailing ? String(trail.at(-1) ?? anchor + 0.5) : undefined,
					hasMore: older.length > trailing,
				},
			});
		}
		const cursor = url.searchParams.get('cursor');
		const rest = cursor === null ? all : all.filter((n) => n < Number(cursor));
		const chunk = posts.find((part) => part.includes(rest[0]));
		const items = chunk ? chunk.slice(chunk.indexOf(rest[0])) : [];
		const more = rest.length > items.length;
		return route.fulfill({
			json: {
				items: items.map(item),
				cursor: more ? String(items.at(-1)) : undefined,
				hasMore: more,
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
const continueButton = (page: Page) =>
	page.getByRole('button', { name: '前回の続きへ', exact: true });
const dismissButton = (page: Page) =>
	page.getByRole('button', { name: '前回の続きの案内を閉じる' });
const gap = (page: Page) => page.locator('.feed-gap');
const continueFailure = (page: Page) => page.locator('.feed-continue-failed');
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

test('jumps to the saved position in one request even with 1000 new posts (#450)', async ({
	page,
}) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 800, height: 700 });
	// 前回は 10 まで読んだ。1020〜11 の1010件が新着で、以前の10ページの上限では届かなかった。
	const mock = { since: 0, failSince: false };
	await open(page, [range(10, null)], pagesOf(1020, 1), mock);
	await continueButton(page).click();
	await expect(continueButton(page)).toHaveCount(0);
	await expect(dividers(page)).toBeInViewport();
	await expectDividerBetween(page, 11, 10);
	expect(mock.since).toBe(1);
	// 移った区間（20〜11）の上に、先頭の区間とのあいだがある。
	await expect(gap(page)).toHaveCount(1);
	const list = await order(page);
	expect(list.indexOf('20')).toBe(list.indexOf('1011') + 2);
	// 境目からつながって見えた分だけ進み、あいだを越えて先頭の区間へは進まない。
	const point = (await readPoint(page))!;
	expect(point).toBeGreaterThanOrEqual(11);
	expect(point).toBeLessThanOrEqual(20);
});

test('when the saved position cannot be loaded, offers retry, moving to what loaded, and close (#450)', async ({
	page,
}) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 375, height: 700 });
	const mock = { since: 0, failSince: true };
	await open(page, [range(10, null)], pagesOf(1020, 1), mock);
	await continueButton(page).click();
	await expect(continueFailure(page)).toContainText(
		'前回の続きまで読み込めませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。',
	);
	await expectStatusLink(continueFailure(page));
	await expect(continueFailure(page).getByRole('button', { name: 'もう一度' })).toBeVisible();
	await expect(continueFailure(page).getByRole('button', { name: '閉じる' })).toBeVisible();
	await continueFailure(page).getByRole('button', { name: '読み込めたところへ移動' }).click();
	await expect(continueFailure(page)).toHaveCount(0);
	await expect(card(page, 1011)).toBeInViewport();
	// 1点は読み込めた最も古いカードまで進み、そこから上へ見えた分はさらに進む。
	const point = (await readPoint(page))!;
	expect(point).toBeGreaterThanOrEqual(1011);
	expect(point).toBeLessThan(1020);
	// リロードしても同じ失敗は出ない。境目は1ページ目にあるので、位置からの取得なしで移れる。
	await reload(page);
	await expect(continueFailure(page)).toHaveCount(0);
	const requests = mock.since;
	await continueButton(page).click();
	await expectDividerBetween(page, point + 1, point);
	expect(mock.since).toBe(requests);
});

test('the failure message goes away once the reader reaches the boundary by scrolling (#450)', async ({
	page,
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 800, height: 700 });
	await open(page, [range(20, null)], pagesOf(44, 5), { since: 0, failSince: true });
	await continueButton(page).click();
	await expect(continueFailure(page)).toBeVisible();
	for (let i = 0; i < 40 && !(await card(page, 20).isVisible()); i++) {
		await page.mouse.wheel(0, 600);
		await page.waitForTimeout(150);
	}
	await card(page, 20).scrollIntoViewIfNeeded();
	await expect(continueFailure(page)).toHaveCount(0);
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

/*
 * スクロール位置を奪わないことの確認（FEED-29、#450 の後の「先頭へ行くと下へ戻される」の再発防止）。
 *
 * 以前のe2eはこれを見逃した。モックが即座に応答するので、あいだの読み込みは利用者が動く前に
 * 終わり、移動直後の位置と、ゆっくり上へ読む操作だけを見ていた。先頭へ戻る操作も、
 * 操作の後に時間をおいて位置を確かめることもなかった。
 *
 * そのため、ここでは次の観点で確かめる。プログラムがスクロールを動かす処理を足すときは、
 * 同じ観点のテストを加えること。
 * - 応答を遅らせる（mock.delay）。待っているあいだに利用者が別の場所へ動く。
 * - 動いた先は先頭だけでなく途中も試し、操作はプログラムのスクロール（scrollTo）と
 *   利用者の操作（ホイール）の両方で行う。
 * - 応答が返った後もしばらく待ち（expectScrollHeld）、位置が奪われていないことを確かめる。
 * - 一方で、上へ読んでいる人のためにカードの位置を保つ処理は残っていることも確かめる。
 */
/** 応答が返るまで待ち、さらに時間をおいても、スクロール位置が y のままか。 */
async function expectScrollHeld(page: Page, y: number, wait: number) {
	await page.waitForTimeout(wait);
	expect(await page.evaluate(() => scrollY)).toBe(y);
	await page.waitForTimeout(1_000);
	expect(await page.evaluate(() => scrollY)).toBe(y);
}
for (const viewport of [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 700 },
]) {
	for (const how of ['scrollTo', 'wheel'] as const) {
		test(`keeps the scroll position: stays at the top after jumping and going back to the top by ${how} (${viewport.name})`, async ({
			page,
		}) => {
			test.setTimeout(60_000);
			await page.setViewportSize(viewport);
			const mock: Mock = { since: 0, failSince: false };
			await open(page, [range(10, null)], pagesOf(1020, 1), mock);
			await continueButton(page).click();
			await expect(dividers(page)).toBeInViewport();
			// ここからの位置からの取得（あいだの読み込み）は返るまでに時間がかかる。
			mock.delay = 1_500;
			const requests = mock.since;
			if (how === 'scrollTo') {
				await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
			} else {
				await page.mouse.move(viewport.width / 2, viewport.height / 2);
				for (let i = 0; i < 30 && (await page.evaluate(() => scrollY)) > 0; i++) {
					await page.mouse.wheel(0, -400);
					await page.waitForTimeout(16);
				}
			}
			await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
			// 通過したあいだの読み込みが始まり、返ってくるまで待つ。
			await expect.poll(() => mock.since).toBeGreaterThan(requests);
			await expectScrollHeld(page, 0, mock.delay + 500);
			await expect(card(page, 1020)).toBeInViewport();
		});
	}
}

/** あいだを、見えている範囲の上の方（上へ読み進めて届いたところ）へ出す。 */
async function bringGapNearTop(page: Page) {
	await page.evaluate(() => {
		const rect = document.querySelector('.feed-gap')!.getBoundingClientRect();
		window.scrollBy({ top: rect.top - innerHeight * 0.2, behavior: 'instant' });
	});
}

for (const viewport of [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 700 },
]) {
	test(`keeps the scroll position: reading up into a slow gap keeps the card below it still (${viewport.name})`, async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize(viewport);
		const mock: Mock = { since: 0, failSince: false };
		await open(page, [range(10, null)], pagesOf(1020, 1), mock);
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		mock.delay = 1_000;
		const requests = mock.since;
		await bringGapNearTop(page);
		await expect.poll(() => mock.since).toBeGreaterThan(requests);
		const before = (await card(page, 20).boundingBox())!.y;
		await expect(card(page, 21)).toHaveCount(1, { timeout: 10_000 });
		await page.waitForTimeout(200);
		expect(Math.abs((await card(page, 20).boundingBox())!.y - before)).toBeLessThan(2);
	});

	test(`keeps the scroll position: stopping partway up while the gap loads stays where the reader stopped (${viewport.name})`, async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize(viewport);
		const mock: Mock = { since: 0, failSince: false };
		await open(page, [range(10, null)], pagesOf(1020, 1), mock);
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		mock.delay = 1_500;
		const requests = mock.since;
		await bringGapNearTop(page);
		await expect.poll(() => mock.since).toBeGreaterThan(requests);
		// 読み込みを待たずに、先頭の区間の途中まで上る。
		await card(page, 1015).evaluate((node) => node.scrollIntoView({ block: 'center' }));
		const stopped = await page.evaluate(() => scrollY);
		await expect(card(page, 21)).toHaveCount(1, { timeout: 10_000 });
		await expectScrollHeld(page, stopped, 500);
		await expect(card(page, 1015)).toBeInViewport();
	});
}

/*
 * 「前回の続き」の案内の状態遷移表（FEED-14）に沿った通しの確認。
 *
 * 状態はフィードごとに持ち、保存するのは最新の既読の1点だけなので、完了したかどうかは
 * リロードの後に案内が出ないことで確かめる。どの通しでも、ボタンが消えたことに加えて
 * 1点（readPoint）とリロード後の表示を見る。表示中の印だけを見ると、#450の後の
 * 「先頭へ戻ってもリロードでボタンが戻る」を見逃す。
 */
const switchTab = (page: Page) => page.getByRole('button', { name: 'タブを切り替え' }).click();
/** 移った後に、一気に先頭へ戻る。how は利用者の操作の種類。 */
async function jumpBackToTop(page: Page, how: 'scrollTo' | 'wheel') {
	if (how === 'scrollTo') {
		await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
	} else {
		const viewport = page.viewportSize()!;
		await page.mouse.move(viewport.width / 2, viewport.height / 2);
		for (let i = 0; i < 40 && (await page.evaluate(() => scrollY)) > 0; i++) {
			await page.mouse.wheel(0, -1500);
			await page.waitForTimeout(16);
		}
	}
	await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
}
async function expectNoGuidanceAfterReload(page: Page, top: number) {
	await reload(page);
	await expect(card(page, top)).toBeInViewport();
	await page.waitForTimeout(300);
	await expect(dividers(page)).toHaveCount(0);
	await expect(continueButton(page)).toHaveCount(0);
	await expect(continueFailure(page)).toHaveCount(0);
	expect(await readPoint(page)).toBe(top);
}

test.describe('continue guidance state table (FEED-14)', () => {
	for (const viewport of [
		{ name: 'desktop', width: 800, height: 700 },
		{ name: 'phone', width: 375, height: 700 },
	]) {
		test(`1. arrived → read up to the top → done; nothing after a reload (${viewport.name})`, async ({
			page,
		}) => {
			test.setTimeout(90_000);
			await page.setViewportSize(viewport);
			// 前回は 20 まで読んだ。44〜21 が新着で、1画面より長い。
			await open(page, [range(20, null)], pagesOf(44, 5));
			await continueButton(page).click();
			await expect(continueButton(page)).toHaveCount(0);
			// 移った区間（30〜21）と先頭の区間（44〜35）のあいだは、上へ読むと読み込まれてつながる。
			await expect(gap(page)).toHaveCount(1);
			await readUpToTop(page);
			await expect(card(page, 44)).toBeInViewport();
			await expect(gap(page)).toHaveCount(0);
			const list = (await order(page)).filter((n) => n && n !== 'divider').map(Number);
			expect(new Set(list).size).toBe(list.length);
			expect(list).toEqual([...list].sort((a, b) => b - a));
			await expect(continueButton(page)).toHaveCount(0);
			// 区切り線は表示の間は開いた時点の位置のまま。
			await expectDividerBetween(page, 21, 20);
			await expectNoGuidanceAfterReload(page, 44);
		});

		for (const how of ['scrollTo', 'wheel'] as const) {
			test(`2. arrived → back to the top at once by ${how}, gap still open → done (plan B) (${viewport.name})`, async ({
				page,
			}) => {
				test.setTimeout(60_000);
				await page.setViewportSize(viewport);
				await open(page, [range(10, null)], pagesOf(1020, 1));
				await continueButton(page).click();
				await expect(dividers(page)).toBeInViewport();
				await jumpBackToTop(page, how);
				await expect(card(page, 1020)).toBeInViewport();
				// 1010枚のあいだはつながっていないが、先頭へ戻ったので完了。
				await expect(gap(page)).toHaveCount(1);
				await expect.poll(() => readPoint(page)).toBe(1020);
				await expect(continueButton(page)).toHaveCount(0);
				await expectNoGuidanceAfterReload(page, 1020);
			});
		}
	}

	test('3. arrived → switch tabs partway → come back: the state is kept', async ({ page }) => {
		test.setTimeout(90_000);
		await page.setViewportSize({ width: 800, height: 700 });
		await open(page, [range(10, null)], pagesOf(1020, 1));
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		// 境目から少し上へ読んだところで、別のタブへ。
		await page.mouse.move(400, 350);
		await page.mouse.wheel(0, -300);
		await page.waitForTimeout(300);
		const point = (await readPoint(page))!;
		expect(point).toBeGreaterThanOrEqual(11);
		expect(point).toBeLessThan(1011);
		await switchTab(page);
		await expect(card(page, 1020)).toHaveCount(0);
		await switchTab(page);
		await expect(card(page, 1020)).toHaveCount(1);
		await page.waitForTimeout(500);
		// 到達のまま：ボタンは出ず、区切り線は開いた時点の位置、1点も変わらない。
		// 戻った直後に先頭が見えていても、先頭へ戻ったとは数えない。
		await expect(continueButton(page)).toHaveCount(0);
		await expectDividerBetween(page, 11, 10);
		await expect(gap(page)).toHaveCount(1);
		expect(await readPoint(page)).toBe(point);
		// 利用者が下へ動いてから先頭へ戻ると完了になる。
		await page.mouse.wheel(0, 1500);
		await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(600);
		await jumpBackToTop(page, 'wheel');
		await expect.poll(() => readPoint(page)).toBe(1020);
		await expectNoGuidanceAfterReload(page, 1020);
	});

	test('3b. arrived → leave partway (reload) → the guidance comes back', async ({ page }) => {
		test.setTimeout(60_000);
		await page.setViewportSize({ width: 800, height: 700 });
		await open(page, [range(10, null)], pagesOf(1020, 1));
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		await page.waitForTimeout(300);
		const point = (await readPoint(page))!;
		expect(point).toBeLessThan(1011);
		await reload(page);
		await expect(continueButton(page)).toBeVisible();
		await continueButton(page).click();
		await expectDividerBetween(page, point + 1, point);
	});

	test('4. offered → look only around the top → the button stays after a reload', async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize({ width: 800, height: 700 });
		await open(page, [range(20, null)], pagesOf(44, 5));
		await expect(card(page, 44)).toBeInViewport();
		await expect(continueButton(page)).toBeVisible();
		// 境目に届く前に、先頭から少し下りてまた先頭へ戻る。
		await page.mouse.move(400, 350);
		await page.mouse.wheel(0, 500);
		await page.waitForTimeout(300);
		await jumpBackToTop(page, 'wheel');
		await page.waitForTimeout(300);
		expect(await readPoint(page)).toBe(20);
		await reload(page);
		await expect(continueButton(page)).toBeVisible();
		await continueButton(page).click();
		await expectDividerBetween(page, 21, 20);
	});

	test('5. offered → close → nothing after a reload', async ({ page }) => {
		await page.setViewportSize({ width: 800, height: 700 });
		await open(page, [range(10, null)], pagesOf(1020, 1));
		const box = (await dismissButton(page).boundingBox())!;
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
		await dismissButton(page).click();
		await expect(continueButton(page)).toHaveCount(0);
		expect(await readPoint(page)).toBe(1020);
		await expectNoGuidanceAfterReload(page, 1020);
	});

	test('6a. failed → close → nothing after a reload', async ({ page }) => {
		test.setTimeout(60_000);
		await page.setViewportSize({ width: 375, height: 700 });
		const mock = { since: 0, failSince: true };
		await open(page, [range(10, null)], pagesOf(1020, 1), mock);
		await continueButton(page).click();
		await expect(continueFailure(page)).toBeVisible();
		await continueFailure(page).getByRole('button', { name: '閉じる' }).click();
		await expect(continueFailure(page)).toHaveCount(0);
		await expect(continueButton(page)).toHaveCount(0);
		expect(await readPoint(page)).toBe(1020);
		await expectNoGuidanceAfterReload(page, 1020);
	});

	test('6b. failed → move to what loaded → back to the top → nothing after a reload', async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize({ width: 375, height: 700 });
		const mock = { since: 0, failSince: true };
		await open(page, [range(10, null)], pagesOf(1020, 1), mock);
		await continueButton(page).click();
		await continueFailure(page).getByRole('button', { name: '読み込めたところへ移動' }).click();
		await expect(continueFailure(page)).toHaveCount(0);
		await expect(card(page, 1011)).toBeInViewport();
		await expect(continueButton(page)).toHaveCount(0);
		await jumpBackToTop(page, 'scrollTo');
		await expect.poll(() => readPoint(page)).toBe(1020);
		await expectNoGuidanceAfterReload(page, 1020);
	});

	for (const viewport of [
		{ name: 'desktop', width: 1280, height: 800 },
		{ name: 'phone', width: 390, height: 700 },
	]) {
		test(`7a. back to the top while the gap is still loading: done, and the scroll is not taken (#452) (${viewport.name})`, async ({
			page,
		}) => {
			test.setTimeout(60_000);
			await page.setViewportSize(viewport);
			const mock: Mock = { since: 0, failSince: false };
			await open(page, [range(10, null)], pagesOf(1020, 1), mock);
			await continueButton(page).click();
			await expect(dividers(page)).toBeInViewport();
			mock.delay = 1_500;
			const requests = mock.since;
			await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
			await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
			await expect.poll(() => mock.since).toBeGreaterThan(requests);
			await expectScrollHeld(page, 0, mock.delay + 500);
			await expect(card(page, 1020)).toBeInViewport();
			expect(await readPoint(page)).toBe(1020);
			await expectNoGuidanceAfterReload(page, 1020);
		});
	}

	test('7b. back to the top after the gap is joined: done', async ({ page }) => {
		test.setTimeout(60_000);
		await page.setViewportSize({ width: 800, height: 700 });
		await open(page, [range(20, null)], pagesOf(44, 5));
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		await bringGapNearTop(page);
		await expect(gap(page)).toHaveCount(0);
		await expect(card(page, 44)).not.toBeInViewport();
		await jumpBackToTop(page, 'scrollTo');
		await expect.poll(() => readPoint(page)).toBe(44);
		await expectNoGuidanceAfterReload(page, 44);
	});

	test('8. new posts after completing: the next visit guides from the new baseline', async ({
		page,
	}) => {
		test.setTimeout(60_000);
		await page.setViewportSize({ width: 800, height: 700 });
		const posts = pagesOf(44, 5);
		await open(page, [range(20, null)], posts);
		await continueButton(page).click();
		await expect(dividers(page)).toBeInViewport();
		await jumpBackToTop(page, 'scrollTo');
		await expect.poll(() => readPoint(page)).toBe(44);
		// 80〜45 が届いた後に開き直す。
		posts.unshift(...pagesOf(80, 45));
		await reload(page);
		await expect(card(page, 80)).toBeInViewport();
		await expect(continueButton(page)).toBeVisible();
		await continueButton(page).click();
		await expectDividerBetween(page, 45, 44);
	});
});
