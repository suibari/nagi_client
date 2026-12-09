import { describe, expect, it, vi } from 'vitest';
import type { FeedItem } from '$lib/api/types';
import { Feed } from './feed.svelte';
import {
	MAX_READ_RANGES,
	createFeedReadRanges,
	inRanges,
	mergeRanges,
	type ReadRange,
} from './read-ranges.svelte';

vi.mock('$lib/i18n/postTranslations.svelte', () => ({
	postTranslations: { prepare: vi.fn() },
}));

const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
const pos = (n: number) => ({ indexedAt: at(n), uri: `at://x/${n}` });
const range = (newest: number, oldest: number | null): ReadRange => ({
	newest: pos(newest),
	oldest: oldest === null ? null : pos(oldest),
});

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
/** 新しい順（n の大きい順）に並んだ1ページを返すフィード。 */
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

describe('read ranges (FEED-13)', () => {
	it('merges overlapping ranges and keeps gaps', () => {
		const merged = mergeRanges([range(10, 8), range(3, null)], [range(9, 6)]);
		expect(merged).toEqual([range(10, 6), range(3, null)]);
		expect(inRanges(merged, pos(7))).toBe(true);
		expect(inRanges(merged, pos(5))).toBe(false);
		expect(inRanges(merged, pos(1))).toBe(true);
	});

	it('folds the oldest two ranges when over the limit', () => {
		const many = Array.from({ length: MAX_READ_RANGES + 1 }, (_, i) =>
			range(100 - i * 3, 99 - i * 3),
		);
		const merged = mergeRanges(many);
		expect(merged).toHaveLength(MAX_READ_RANGES);
		expect(merged.at(-1)).toEqual({ newest: many.at(-2)!.newest, oldest: many.at(-1)!.oldest });
	});

	it('takes over the per-account read position as everything up to it', () => {
		const { values, storage } = memoryStorage();
		values.set('old', JSON.stringify({ initialized: true, seen: pos(5) }));
		const ranges = createFeedReadRanges('new', 'old', () => storage);
		const view = ranges.openView();
		expect(view.active).toBe(true);
		expect(view.isRead(pos(4))).toBe(true);
		expect(view.isRead(pos(6))).toBe(false);
		ranges.add([range(8, 7)]);
		expect(values.has('old')).toBe(false);
		expect(JSON.parse(values.get('new')!).ranges).toHaveLength(2);
	});

	it('never shrinks and merges what another tab saved', () => {
		const { storage } = memoryStorage();
		const a = createFeedReadRanges('k', undefined, () => storage);
		a.initialize(pos(3));
		const b = createFeedReadRanges('k', undefined, () => storage);
		b.add([range(9, 8)]);
		a.add([range(6, 5)]);
		const view = createFeedReadRanges('k', undefined, () => storage).openView();
		for (const n of [1, 5, 6, 8, 9]) expect(view.isRead(pos(n))).toBe(true);
		expect(view.isRead(pos(7))).toBe(false);
	});

	it('stops writing after dispose', () => {
		const { values, storage } = memoryStorage();
		const ranges = createFeedReadRanges('k', undefined, () => storage);
		ranges.initialize(pos(3));
		values.clear();
		ranges.dispose();
		ranges.add([range(9, 8)]);
		expect(values.size).toBe(0);
	});
});

describe('feed reading (FEED-13/14)', () => {
	it('starts a new device from the first item it shows, without marks', async () => {
		const { storage } = memoryStorage();
		const ranges = createFeedReadRanges('k', undefined, () => storage);
		const feed = new Feed(pages([9, 8, 7]), undefined, undefined, ranges);
		await feed.load();
		expect(feed.resumable).toBe(false);
		expect(feed.isUnread(feed.items[0])).toBe(false);
		expect(ranges.isReadNow(pos(5))).toBe(true);
	});

	it('only marks what was shown, and leaves the rest as a gap to continue from', async () => {
		const { storage } = memoryStorage();
		const ranges = createFeedReadRanges('k', undefined, () => storage);
		ranges.initialize(pos(3));
		const first = new Feed(pages([9, 8, 7, 6, 5, 4, 3, 2]), undefined, undefined, ranges);
		await first.load();
		expect(first.isUnread(first.items[0])).toBe(true);
		// 9〜7だけを見て閉じる。6〜4は見ていない。
		for (const entry of first.items.slice(0, 3)) first.markSeen(entry);
		expect(ranges.isReadNow(pos(7))).toBe(true);
		expect(ranges.isReadNow(pos(5))).toBe(false);

		const next = new Feed(pages([11, 10, 9, 8, 7, 6, 5, 4, 3, 2]), undefined, undefined, ranges);
		await next.load();
		expect(next.resumable).toBe(true);
		expect(next.isUnread(next.items[0])).toBe(true);
		expect(next.isReadAtOpen(next.items[2])).toBe(true);
		expect(next.continueTarget()?.uri).toBe('at://x/6');
		// 続けて見ていくと、読み残しが埋まり、以前の範囲とつながる。
		for (const entry of next.items) next.markSeen(entry);
		expect(next.continueReached).toBe(true);
		const after = ranges.openView();
		expect(after.continueBelow).toBeUndefined();
		expect(after.isRead(pos(5))).toBe(true);
	});

	it('does not mark cards added above by a refresh until they are shown', async () => {
		const { storage } = memoryStorage();
		const ranges = createFeedReadRanges('k', undefined, () => storage);
		ranges.initialize(pos(5));
		let chunk = [5, 4, 3];
		const feed = new Feed(
			async () => ({ items: chunk.map((n) => item(n)), hasMore: false }),
			undefined,
			undefined,
			ranges,
		);
		await feed.load();
		chunk = [8, 7, 5, 4, 3];
		await feed.refresh();
		feed.markSeen(feed.items.find((entry) => entry.uri === 'at://x/4')!);
		expect(ranges.isReadNow(pos(8))).toBe(false);
		expect(ranges.isReadNow(pos(7))).toBe(false);
	});

	it('loads more pages to find where the reader stopped, up to the limit', async () => {
		const { storage } = memoryStorage();
		const ranges = createFeedReadRanges('k', undefined, () => storage);
		ranges.initialize(pos(1));
		ranges.add([range(40, 30)]);
		const feed = new Feed(
			pages([40, 39], [38, 37], [36, 35], [34, 33], [32, 31], [29, 28]),
			undefined,
			undefined,
			ranges,
		);
		await feed.load();
		expect(feed.continueTarget()).toBeUndefined();
		expect((await feed.loadUntilContinue())?.uri).toBe('at://x/29');

		const far = createFeedReadRanges('far', undefined, () => storage);
		far.initialize(pos(1));
		far.add([range(100, 50)]);
		const chunks = Array.from({ length: 20 }, (_, i) => [100 - i * 2, 99 - i * 2]);
		const deep = new Feed(pages(...chunks), undefined, undefined, far);
		await deep.load();
		expect(await deep.loadUntilContinue()).toBeNull();
		expect(deep.items).toHaveLength(22);
	});
	describe('read divider (FEED-14, #355)', () => {
		async function openWith(stored: ReadRange[], ...chunks: number[][]) {
			const { storage } = memoryStorage();
			const ranges = createFeedReadRanges('k', undefined, () => storage);
			ranges.initialize(stored.at(-1)!.newest);
			ranges.add(stored);
			const feed = new Feed(pages(...chunks), undefined, undefined, ranges);
			await feed.load();
			return feed;
		}

		it('puts the only divider below the new posts when nothing was left unread', async () => {
			const feed = await openWith([range(20, null)], [24, 23, 22, 21, 20, 19]);
			expect(feed.readDividerBefore()).toBe('at://x/20');
		});

		it('puts the only divider where the reader stopped, not below the new posts', async () => {
			// 前回は 30〜26 だけ読んで閉じ、その後 34〜31 が届いた。
			const feed = await openWith(
				[range(30, 26), range(20, null)],
				[34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19],
			);
			expect(feed.readDividerBefore()).toBe('at://x/25');
		});

		it('waits for the continuation to load instead of showing a divider that would move', async () => {
			const feed = await openWith([range(40, 26), range(10, null)], [44, 43, 42, 41, 40], [39]);
			expect(feed.readDividerBefore()).toBeUndefined();
		});

		it('falls back to the end of the new posts when the gap turns out empty', async () => {
			const feed = await openWith([range(30, 26), range(25, null)], [32, 31, 30, 26, 25, 24]);
			expect(feed.readDividerBefore()).toBe('at://x/30');
		});

		it('does not mark the ends of older gaps further down', async () => {
			const all = Array.from({ length: 30 }, (_, i) => 34 - i);
			const feed = await openWith([range(30, 26), range(20, 15), range(10, null)], all);
			expect(feed.readDividerBefore()).toBe('at://x/25');
		});
	});
});
