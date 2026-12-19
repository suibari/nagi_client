import { describe, expect, it, vi } from 'vitest';
import type { FeedItem } from '$lib/api/types';
import { Feed, feedKey } from './feed.svelte';
import { positionToken } from './position-token';
import { createFeedReadPoint } from './read-point.svelte';

vi.mock('$lib/i18n/postTranslations.svelte', () => ({
	postTranslations: { prepare: vi.fn() },
}));

const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
const pos = (n: number) => ({ indexedAt: at(n), uri: `at://x/${n}` });
const numberOf = (uri?: string) => (uri ? Number(uri.split('/').pop()) : undefined);

function memoryStorage() {
	const values = new Map<string, string>();
	return {
		values,
		storage: {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => void values.set(key, value),
			removeItem: (key: string) => void values.delete(key),
		} as unknown as Storage,
	};
}

function item(n: number, author = 'did:plc:other'): FeedItem {
	return {
		uri: `at://x/${n}`,
		cid: `c${n}`,
		author: { did: author, handle: 'other.test' },
		text: `post ${n}`,
		createdAt: at(n),
		indexedAt: at(n),
		reactions: [],
		isBot: false,
		isAffirmation: false,
	};
}
/** 新しい順（n の大きい順）に並んだページを返すフィード。 */
function pages(...chunks: number[][]) {
	return async (cursor?: string) => {
		const index = cursor ? Number(cursor) : 0;
		const chunk = chunks[index] ?? [];
		return {
			items: chunk.map((n) => item(n)),
			cursor: index + 1 < chunks.length ? String(index + 1) : undefined,
			hasMore: index + 1 < chunks.length,
		};
	};
}
/** newest から oldest まで（新しい順）を size 件ずつのページに分ける。 */
function pagesOf(newest: number, oldest: number, size = 10) {
	const all = Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
	const chunks: number[][] = [];
	for (let i = 0; i < all.length; i += size) chunks.push(all.slice(i, i + size));
	return chunks;
}
/**
 * newest〜oldest の投稿を持つ AppView のモック。通常の取得（cursor は「この番号より古い」）と、
 * 位置からの取得（API-30）の両方に答え、呼ばれた回数を数える。
 */
function server(newest: number, oldest: number, size = 10) {
	const all = Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
	const calls = { fetch: 0, since: 0 };
	const fetcher = async (cursor?: string) => {
		calls.fetch++;
		const rest = cursor ? all.filter((n) => n < Number(cursor)) : all;
		const chunk = rest.slice(0, size);
		const more = rest.length > size;
		return {
			items: chunk.map((n) => item(n)),
			cursor: more ? String(chunk.at(-1)) : undefined,
			hasMore: more,
		};
	};
	const fetchSince = async (since: string, trailing: number) => {
		calls.since++;
		const [, uri] = JSON.parse(atob(since.replace(/-/g, '+').replace(/_/g, '/'))) as string[];
		const anchor = numberOf(uri)!;
		const newer = all.filter((n) => n > anchor).reverse();
		const older = all.filter((n) => n <= anchor);
		const items = newer.slice(0, size);
		const trail = older.slice(0, trailing);
		const hasNewer = newer.length > size;
		return {
			items: items.map((n) => item(n)),
			newerCursor: hasNewer ? positionToken(pos(items.at(-1)!)) : undefined,
			hasNewer,
			trailing: trail.map((n) => item(n)),
			cursor: older.length > trailing ? String(trail.at(-1) ?? anchor + 0.5) : undefined,
			hasMore: older.length > trailing,
		};
	};
	return { fetcher, fetchSince, calls };
}
const numbersOf = (feed: Feed) => feed.items.map((entry) => numberOf(entry.uri)!);
/** 一覧が新しい順で、同じカードが2回出ていない。 */
const expectOrdered = (feed: Feed) => {
	const numbers = numbersOf(feed);
	expect(new Set(numbers).size).toBe(numbers.length);
	expect(numbers).toEqual([...numbers].sort((a, b) => b - a));
};
const seeAll = (feed: Feed, numbers: number[]) => {
	for (const n of numbers) feed.markSeen(feed.items.find((entry) => entry.uri === `at://x/${n}`)!);
};

describe('read point storage (FEED-13)', () => {
	it('only moves forward and takes what another tab saved', () => {
		const { storage } = memoryStorage();
		const point = createFeedReadPoint('k', {}, () => storage);
		point.initialize(pos(10));
		point.advance(pos(8));
		expect(numberOf(point.current?.uri)).toBe(10);
		const other = createFeedReadPoint('k', {}, () => storage);
		other.advance(pos(15));
		point.advance(pos(12));
		expect(numberOf(point.current?.uri)).toBe(15);
	});

	it('takes over the newest end of the read ranges, dropping the older unread', () => {
		const { storage, values } = memoryStorage();
		values.set(
			'v3',
			JSON.stringify({
				initialized: true,
				ranges: [
					{ newest: pos(40), oldest: pos(26) },
					{ newest: pos(10), oldest: null },
				],
			}),
		);
		const point = createFeedReadPoint('v4', { ranges: 'v3', point: 'v2' }, () => storage);
		const view = point.openView();
		expect(view.active).toBe(true);
		expect(numberOf(view.baseline?.uri)).toBe(40);
		// 以前の読み残し（25〜11）は、1点より前なので既読として扱う。
		expect(view.isRead(pos(20))).toBe(true);
		point.advance(pos(44));
		expect(values.has('v3')).toBe(false);
		expect(JSON.parse(values.get('v4')!).seen.uri).toBe('at://x/44');
	});

	it('takes over the single read position from before the ranges', () => {
		const { storage, values } = memoryStorage();
		values.set('v2', JSON.stringify({ initialized: true, seen: pos(7) }));
		const point = createFeedReadPoint('v4', { ranges: 'v3', point: 'v2' }, () => storage);
		expect(numberOf(point.openView().baseline?.uri)).toBe(7);
	});

	it('stops writing after dispose', () => {
		const { storage, values } = memoryStorage();
		const point = createFeedReadPoint('k', {}, () => storage);
		point.initialize(pos(1));
		point.dispose();
		point.advance(pos(5));
		expect(JSON.parse(values.get('k')!).seen.uri).toBe('at://x/1');
	});
});

describe('feed reading (FEED-13/14)', () => {
	async function openAt(point: number | undefined, ...chunks: number[][]) {
		const { storage } = memoryStorage();
		const readPoint = createFeedReadPoint('k', {}, () => storage);
		if (point !== undefined) readPoint.initialize(pos(point));
		const feed = new Feed(pages(...chunks), undefined, undefined, readPoint);
		await feed.load();
		return {
			feed,
			readPoint,
			reopen: async () => {
				const next = new Feed(pages(...chunks), undefined, undefined, readPoint);
				await next.load();
				return next;
			},
		};
	}
	/** 位置からの取得に答える AppView で開く。 */
	async function openOn(point: number, api: ReturnType<typeof server>) {
		const { storage } = memoryStorage();
		const readPoint = createFeedReadPoint('k', {}, () => storage);
		readPoint.initialize(pos(point));
		const open = async () => {
			const feed = new Feed(api.fetcher, undefined, undefined, readPoint, api.fetchSince);
			await feed.load();
			return feed;
		};
		return { feed: await open(), readPoint, reopen: open };
	}

	it('starts a new device from the first item it shows, without marks', async () => {
		const { feed, readPoint } = await openAt(undefined, [9, 8, 7]);
		expect(feed.resumable).toBe(false);
		expect(feed.isUnread(feed.items[0])).toBe(false);
		expect(numberOf(readPoint.current?.uri)).toBe(9);
		expect(feed.continueTarget()).toBeNull();
	});

	it('#363-1: reading the new posts through moves the point, so nothing is left to continue', async () => {
		const { feed, readPoint, reopen } = await openAt(20, ...pagesOf(44, 5));
		await feed.loadMore();
		await feed.loadMore();
		// 上から新着を読み、境目（20）まで届いた。
		seeAll(feed, pagesOf(44, 21, 100)[0]);
		expect(numberOf(readPoint.current?.uri)).toBe(44);
		const next = await reopen();
		expect(next.continueTarget()).toBeNull();
		expect(next.readDividerBefore()).toBeUndefined();
	});

	it('#363-1: reading up from the boundary moves the point step by step', async () => {
		const { feed, readPoint, reopen } = await openOn(20, server(44, 5));
		const target = await feed.continueToReadPoint();
		expect(target?.uri).toBe('at://x/20');
		// 境目から上へ読む。
		seeAll(feed, [21, 22, 23]);
		expect(numberOf(readPoint.current?.uri)).toBe(23);
		seeAll(feed, [24, 25, 26, 27, 28, 29, 30]);
		// あいだ（31〜34）を読み込んでつなぎ、上へ読み切る。
		await feed.fillGap('newer');
		expect(feed.gap).toBeUndefined();
		seeAll(feed, pagesOf(44, 31, 100)[0].reverse());
		expect(numberOf(readPoint.current?.uri)).toBe(44);
		expect((await reopen()).continueTarget()).toBeNull();
	});

	it('does not move the point past cards that were skipped', async () => {
		const { feed, readPoint, reopen } = await openOn(20, server(44, 5));
		await feed.loadMore();
		await feed.loadMore();
		// 先頭だけを見て閉じる。境目までつながっていないので進まない。
		seeAll(feed, [44, 43, 42]);
		// 境目のすぐ上を見ても、間（41〜22）を飛ばしているので 21 までしか進まない。
		seeAll(feed, [21]);
		expect(numberOf(readPoint.current?.uri)).toBe(21);
		const next = await reopen();
		expect((await next.continueToReadPoint())?.uri).toBe('at://x/21');
	});

	it('does not count cards added above by a refresh until they are shown', async () => {
		const { storage } = memoryStorage();
		const readPoint = createFeedReadPoint('k', {}, () => storage);
		readPoint.initialize(pos(5));
		let chunk = [5, 4, 3];
		const feed = new Feed(
			async () => ({ items: chunk.map((n) => item(n)), hasMore: false }),
			undefined,
			undefined,
			readPoint,
		);
		await feed.load();
		chunk = [8, 7, 5, 4, 3];
		await feed.refresh();
		seeAll(feed, [4, 8]);
		expect(numberOf(readPoint.current?.uri)).toBe(5);
		seeAll(feed, [7]);
		expect(numberOf(readPoint.current?.uri)).toBe(8);
	});

	describe('continue to the read point (FEED-14)', () => {
		it('reaches the boundary in one round trip even with 1000 new posts', async () => {
			const api = server(1020, -100);
			const { feed } = await openOn(20, api);
			expect(feed.continueTarget()).toBeUndefined();
			const target = await feed.continueToReadPoint();
			expect(target?.uri).toBe('at://x/20');
			expect(api.calls.since).toBe(1);
			expect(feed.readDividerBefore()).toBe('at://x/20');
			// 移った区間（30〜21）の上に、先頭の区間（1020〜1011）とのあいだがある。
			expect(feed.gap?.belowKey).toBe('at://x/30');
			expectOrdered(feed);
			// 下へは移った区間の続きを読む。
			const bottom = numbersOf(feed).at(-1)!;
			await feed.loadMore();
			expect(numbersOf(feed).at(-1)).toBe(bottom - 10);
			expectOrdered(feed);
		});

		it('fills the gap upward and joins the head without duplicates', async () => {
			const { feed } = await openOn(20, server(50, 1));
			await feed.continueToReadPoint();
			expect(feed.gap?.belowKey).toBe('at://x/30');
			expect(await feed.fillGap('newer')).toBe(true);
			expect(feed.gap?.belowKey).toBe('at://x/40');
			expectOrdered(feed);
			// 41〜50 は先頭の区間にあるので、重複を除いてつなぎ、あいだを消す。
			expect(await feed.fillGap('newer')).toBe(true);
			expect(feed.gap).toBeUndefined();
			expectOrdered(feed);
			expect(numbersOf(feed).slice(0, 35)).toEqual(pagesOf(50, 16, 100)[0]);
		});

		it('fills the gap downward from the head and joins the jumped section', async () => {
			const { feed } = await openOn(20, server(50, 1));
			await feed.continueToReadPoint();
			await feed.fillGap('older');
			expect(feed.gap?.belowKey).toBe('at://x/30');
			expectOrdered(feed);
			await feed.fillGap('older');
			expect(feed.gap).toBeUndefined();
			expectOrdered(feed);
			expect(numbersOf(feed).slice(0, 35)).toEqual(pagesOf(50, 16, 100)[0]);
		});

		it('tells the caller right before it changes the list, after the response arrives', async () => {
			// 画面の位置合わせは、取得を始めたときではなく書き換える直前の位置で測る（FEED-29）。
			for (const direction of ['newer', 'older'] as const) {
				const { feed } = await openOn(20, server(50, 1));
				await feed.continueToReadPoint();
				const seen: { items: number[]; gap: string | undefined }[] = [];
				const filling = feed.fillGap(direction, () =>
					seen.push({ items: numbersOf(feed), gap: feed.gap?.belowKey }),
				);
				expect(seen).toEqual([]);
				const before = { items: numbersOf(feed), gap: feed.gap?.belowKey };
				await filling;
				expect(seen[0]).toEqual(before);
				// つなぐとき（あいだを消すとき）も、書き換える前に知らせる。
				const last = { items: numbersOf(feed), gap: feed.gap?.belowKey };
				seen.length = 0;
				await feed.fillGap(direction, () =>
					seen.push({ items: numbersOf(feed), gap: feed.gap?.belowKey }),
				);
				expect(feed.gap).toBeUndefined();
				expect(seen[0]).toEqual(last);
				expect(seen.every((entry) => entry.gap === last.gap)).toBe(true);
			}
		});

		it('joins at once when the jumped section reaches the head', async () => {
			const { feed } = await openOn(20, server(35, 1));
			await feed.continueToReadPoint();
			expect(feed.gap).toBeUndefined();
			expectOrdered(feed);
			expect(numbersOf(feed).slice(0, 20)).toEqual(pagesOf(35, 16, 100)[0]);
		});

		it('does not move the point across the gap, and does once it is joined', async () => {
			const { feed, readPoint } = await openOn(20, server(50, 1));
			// 先頭の区間だけを読んでも進まない。
			seeAll(feed, pagesOf(50, 41)[0]);
			expect(numberOf(readPoint.current?.uri)).toBe(20);
			await feed.continueToReadPoint();
			seeAll(feed, pagesOf(50, 41)[0]);
			expect(numberOf(readPoint.current?.uri)).toBe(20);
			// 境目から上の端（30）まで読んでも、あいだを越えて先頭の区間へは進まない。
			seeAll(feed, [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]);
			expect(numberOf(readPoint.current?.uri)).toBe(30);
			// つないだだけでは、見ていない 31〜40 を越えない。
			await feed.fillGap('newer');
			await feed.fillGap('newer');
			expect(feed.gap).toBeUndefined();
			expect(numberOf(readPoint.current?.uri)).toBe(30);
			// つながった後は、前に見た先頭の区間も含めて進む。
			seeAll(feed, [31, 32, 33, 34, 35, 36, 37, 38, 39, 40]);
			expect(numberOf(readPoint.current?.uri)).toBe(50);
		});

		it('rejects an AppView that does not know the saved position', async () => {
			const api = server(1020, 1);
			const old = { ...api, fetchSince: async () => (await api.fetcher()) as never };
			const { feed } = await openOn(20, old);
			await expect(feed.continueToReadPoint()).rejects.toThrow();
		});

		it('waits for an infinite-scroll load in progress instead of failing', async () => {
			const api = server(1020, 1);
			let release!: () => void;
			const gate = new Promise<void>((resolve) => (release = resolve));
			let slow = false;
			const fetcher = async (cursor?: string) => {
				if (slow) await gate;
				return api.fetcher(cursor);
			};
			const { feed } = await openOn(20, { ...api, fetcher });
			slow = true;
			const scrolling = feed.loadMore();
			const continuing = feed.continueToReadPoint();
			release();
			await scrolling;
			expect((await continuing)?.uri).toBe('at://x/20');
			expectOrdered(feed);
			expect(numbersOf(feed).slice(0, 20)).toEqual(pagesOf(1020, 1001, 20)[0]);
		});

		it('keeps going through empty pages while the position moves', async () => {
			const api = server(50, 1);
			let empties = 2;
			const fetchSince = async (since: string, trailing: number) => {
				const page = await api.fetchSince(since, trailing);
				if (trailing > 0 || empties-- <= 0) return page;
				// 除外で1枚も返らないが、続きの位置は進む応答。
				return { ...page, items: [], newerCursor: positionToken(pos(31 + (2 - empties))) };
			};
			const { feed } = await openOn(20, { ...api, fetchSince });
			await feed.continueToReadPoint();
			expect(await feed.fillGap('newer')).toBe(true);
			expect(numbersOf(feed)).toContain(40);
			expectOrdered(feed);
		});

		it('looks further down when nothing at or before the position came back', async () => {
			const api = server(1020, 1);
			const fetchSince = async (since: string) => api.fetchSince(since, 0);
			const { feed } = await openOn(20, { ...api, fetchSince });
			expect((await feed.continueToReadPoint())?.uri).toBe('at://x/20');
			expectOrdered(feed);
		});

		it('keeps the gap under the jumped section when its top card is removed', async () => {
			const { feed } = await openOn(20, server(50, 1));
			await feed.continueToReadPoint();
			feed.removePost('at://x/30');
			expect(feed.gap?.belowKey).toBe('at://x/29');
			expect(feed.items.map(feedKey)).not.toContain('at://x/30');
		});
	});

	// FEED-14 の状態遷移表の各行。状態は Feed ごとに持ち、保存するのは1点だけなので、
	// 「次に開く」は reopen()（同じ1点で新しい Feed を作る）で確かめる。
	describe('continue guidance states (FEED-14)', () => {
		const pointOf = (readPoint: { current?: { uri: string } }) => numberOf(readPoint.current?.uri);

		it('starts offered, and a successful jump goes back to offered until the caller arrives', async () => {
			const { feed } = await openOn(20, server(1020, 1));
			expect(feed.continuePhase).toBe('offered');
			const pending = feed.continueToReadPoint();
			expect(feed.continuePhase).toBe('loading');
			await pending;
			expect(feed.continuePhase).toBe('offered');
			feed.arrive();
			expect(feed.continuePhase).toBe('arrived');
		});

		it('closing the continue button completes and moves the point to the top (FEED-30)', async () => {
			const { feed, readPoint, reopen } = await openOn(20, server(1020, 1));
			expect(feed.continueTarget()).toBeUndefined();
			feed.dismissContinue();
			expect(feed.continuePhase).toBe('done');
			expect(pointOf(readPoint)).toBe(1020);
			const next = await reopen();
			expect(next.continueTarget()).toBeNull();
			expect(next.readDividerBefore()).toBeUndefined();
		});

		it('seeing the boundary arrives without moving past what was seen', async () => {
			const { feed, readPoint } = await openAt(20, [24, 23, 22, 21, 20, 19]);
			seeAll(feed, [20]);
			expect(feed.continuePhase).toBe('arrived');
			expect(pointOf(readPoint)).toBe(20);
		});

		it('plan B: going back to the top after the jump completes, even across the gap', async () => {
			const { feed, readPoint, reopen } = await openOn(20, server(1020, 1));
			await feed.continueToReadPoint();
			feed.arrive();
			seeAll(feed, [20, 21, 22]);
			expect(pointOf(readPoint)).toBe(22);
			expect(feed.gap).toBeDefined();
			expect(feed.reachTop()).toBe(true);
			expect(feed.continuePhase).toBe('done');
			expect(pointOf(readPoint)).toBe(1020);
			// 区切り線は表示の間は開いた時点の位置のまま。
			expect(feed.readDividerBefore()).toBe('at://x/20');
			const next = await reopen();
			expect(next.continueTarget()).toBeNull();
			expect(next.readDividerBefore()).toBeUndefined();
		});

		it('leaving partway after the jump keeps the unread, so the guidance comes back', async () => {
			const { feed, readPoint, reopen } = await openOn(20, server(1020, 1));
			await feed.continueToReadPoint();
			feed.arrive();
			seeAll(feed, [20, 21, 22]);
			const next = await reopen();
			expect(pointOf(readPoint)).toBe(22);
			expect(next.continuePhase).toBe('offered');
			expect(next.continueTarget()).toBeUndefined();
			expect((await next.continueToReadPoint())?.uri).toBe('at://x/22');
		});

		it('reaching the top does nothing before the boundary is reached', async () => {
			const { feed, readPoint, reopen } = await openOn(20, server(1020, 1));
			seeAll(feed, [1020, 1019]);
			expect(feed.reachTop()).toBe(false);
			expect(feed.continuePhase).toBe('offered');
			expect(pointOf(readPoint)).toBe(20);
			expect((await reopen()).continueTarget()).toBeUndefined();
		});

		it('a failure is kept until retry, and seeing the boundary clears it', async () => {
			const api = server(44, 1);
			let fail = true;
			const flaky = {
				...api,
				fetchSince: (since: string, trailing: number) =>
					fail ? Promise.reject(new Error('offline')) : api.fetchSince(since, trailing),
			};
			const { feed } = await openOn(20, flaky);
			await expect(feed.continueToReadPoint()).rejects.toThrow('offline');
			expect(feed.continuePhase).toBe('failed');
			expect(feed.loading).toBe(false);
			fail = false;
			const retry = feed.continueToReadPoint();
			expect(feed.continuePhase).toBe('loading');
			expect((await retry)?.uri).toBe('at://x/20');
			fail = true;
			const other = await openOn(20, flaky);
			await expect(other.feed.continueToReadPoint()).rejects.toThrow();
			await other.feed.loadMore();
			await other.feed.loadMore();
			seeAll(other.feed, [20]);
			expect(other.feed.continuePhase).toBe('arrived');
		});

		it('after a failure, moving settles at the oldest loaded card and arrives there (FEED-31)', async () => {
			const api = server(1020, 1);
			const failing = { ...api, fetchSince: async () => Promise.reject(new Error('offline')) };
			const { feed, readPoint, reopen } = await openOn(20, failing);
			await expect(feed.continueToReadPoint()).rejects.toThrow('offline');
			expect(feed.moveToOldestLoaded()?.uri).toBe('at://x/1011');
			expect(feed.continuePhase).toBe('arrived');
			expect(pointOf(readPoint)).toBe(1011);
			// 次に開くと境目は1ページ目にあり、位置からの取得なしで移れる（同じ失敗にならない）。
			const next = await reopen();
			expect(next.continueTarget()?.uri).toBe('at://x/1011');
			expect((await next.continueToReadPoint())?.uri).toBe('at://x/1011');
			// 移動した先から先頭へ戻れば完了。
			expect(feed.reachTop()).toBe(true);
			expect(pointOf(readPoint)).toBe(1020);
			expect((await reopen()).continueTarget()).toBeNull();
		});

		it('after a failure, closing completes like the close button (FEED-31)', async () => {
			const api = server(1020, 1);
			const failing = { ...api, fetchSince: async () => Promise.reject(new Error('offline')) };
			const { feed, readPoint, reopen } = await openOn(20, failing);
			await expect(feed.continueToReadPoint()).rejects.toThrow('offline');
			feed.dismissContinue();
			expect(feed.continuePhase).toBe('done');
			expect(pointOf(readPoint)).toBe(1020);
			const next = await reopen();
			expect(next.continueTarget()).toBeNull();
		});

		it('stays done: seeing the boundary or reaching the top again changes nothing', async () => {
			const { feed } = await openAt(20, [24, 23, 22, 21, 20, 19]);
			feed.dismissContinue();
			seeAll(feed, [20]);
			expect(feed.reachTop()).toBe(false);
			feed.arrive();
			expect(feed.continuePhase).toBe('done');
		});

		it('guides again from the new baseline once new posts arrive after completing', async () => {
			let newest = 30;
			const { storage } = memoryStorage();
			const readPoint = createFeedReadPoint('k', {}, () => storage);
			readPoint.initialize(pos(20));
			const fetcher = async () => ({
				items: Array.from({ length: newest - 10 }, (_, i) => item(newest - i)),
				hasMore: false,
			});
			const feed = new Feed(fetcher, undefined, undefined, readPoint);
			await feed.load();
			feed.arrive();
			feed.reachTop();
			expect(pointOf(readPoint)).toBe(30);
			newest = 34;
			const next = new Feed(fetcher, undefined, undefined, readPoint);
			await next.load();
			expect(next.continuePhase).toBe('offered');
			expect(next.readDividerBefore()).toBe('at://x/30');
		});
	});

	describe('read divider (FEED-14)', () => {
		it('puts the only divider between the new posts and the newest read', async () => {
			const { feed } = await openAt(20, [24, 23, 22, 21, 20, 19]);
			expect(feed.readDividerBefore()).toBe('at://x/20');
			expect(feed.continueTarget()?.uri).toBe('at://x/20');
		});

		it('shows nothing when there are no new posts', async () => {
			const { feed } = await openAt(24, [24, 23, 22]);
			expect(feed.readDividerBefore()).toBeUndefined();
			expect(feed.continueTarget()).toBeNull();
		});

		it('waits for the boundary to load instead of showing a divider that would move', async () => {
			const { feed } = await openAt(10, [44, 43, 42], [41]);
			expect(feed.readDividerBefore()).toBeUndefined();
			expect(feed.continueTarget()).toBeUndefined();
		});

		it('does not count the viewer’s own posts as new', async () => {
			const { storage } = memoryStorage();
			const readPoint = createFeedReadPoint('k', {}, () => storage);
			readPoint.initialize(pos(20));
			const feed = new Feed(
				async () => ({ items: [item(22, 'did:plc:me'), item(20), item(19)], hasMore: false }),
				undefined,
				undefined,
				readPoint,
			);
			await feed.load();
			expect(feed.readDividerBefore('did:plc:me')).toBeUndefined();
			expect(feed.continueTarget('did:plc:me')).toBeNull();
		});
	});
});
