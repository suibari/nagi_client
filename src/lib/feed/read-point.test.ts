import { describe, expect, it, vi } from 'vitest';
import type { FeedItem } from '$lib/api/types';
import { Feed } from './feed.svelte';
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
		const { feed, readPoint, reopen } = await openAt(20, ...pagesOf(44, 5));
		const target = await feed.loadUntilContinue();
		expect(target?.uri).toBe('at://x/20');
		// 境目から上へ読む。
		seeAll(feed, [21, 22, 23]);
		expect(numberOf(readPoint.current?.uri)).toBe(23);
		seeAll(feed, pagesOf(44, 24, 100)[0].reverse());
		expect(numberOf(readPoint.current?.uri)).toBe(44);
		expect((await reopen()).continueTarget()).toBeNull();
	});

	it('does not move the point past cards that were skipped', async () => {
		const { feed, readPoint, reopen } = await openAt(20, ...pagesOf(44, 5));
		await feed.loadMore();
		await feed.loadMore();
		// 先頭だけを見て閉じる。境目までつながっていないので進まない。
		seeAll(feed, [44, 43, 42]);
		// 境目のすぐ上を見ても、間（41〜22）を飛ばしているので 21 までしか進まない。
		seeAll(feed, [21]);
		expect(numberOf(readPoint.current?.uri)).toBe(21);
		const next = await reopen();
		expect((await next.loadUntilContinue())?.uri).toBe('at://x/21');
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

	it('loads more pages to find the boundary, up to the limit', async () => {
		const { feed } = await openAt(29, [40, 39], [38, 37], [36, 35], [34, 33], [32, 31], [30, 29]);
		expect(feed.continueTarget()).toBeUndefined();
		expect((await feed.loadUntilContinue())?.uri).toBe('at://x/29');

		const chunks = Array.from({ length: 20 }, (_, i) => [100 - i * 2, 99 - i * 2]);
		const { feed: deep } = await openAt(50, ...chunks);
		expect(await deep.loadUntilContinue()).toBeNull();
		expect(deep.items).toHaveLength(22);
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
