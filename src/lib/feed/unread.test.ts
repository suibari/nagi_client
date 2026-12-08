import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const values = new Map<string, string>();
const storage = {
	get length() {
		return values.size;
	},
	key: (i: number) => [...values.keys()][i] ?? null,
	getItem: (key: string) => values.get(key) ?? null,
	setItem: (key: string, value: string) => void values.set(key, value),
	removeItem: (key: string) => void values.delete(key),
};
const post = (indexedAt: string, uri = `at://x/${indexedAt}`) => ({ indexedAt, uri });

async function load() {
	vi.resetModules();
	return import('./unread.svelte');
}

beforeEach(() => {
	values.clear();
	Object.assign(globalThis, { window: { localStorage: storage }, localStorage: storage });
});
afterEach(() => {
	delete (globalThis as { window?: unknown }).window;
	delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('feed read state per account (UNREAD-02)', () => {
	it('does not carry what account A read into account B or guest', async () => {
		const { feedRead } = await load();
		const a = feedRead('home', 'did:plc:a');
		a.openView().advance(post('2026-12-01T00:00:00Z'));
		a.openView().advance(post('2026-12-08T00:00:00Z'));

		const b = feedRead('home', 'did:plc:b');
		b.openView().advance(post('2026-12-01T00:00:00Z'));
		const view = b.openView();
		expect(view.isUnread(post('2026-12-05T00:00:00Z'))).toBe(true);
		expect(feedRead('home').storageKey).not.toBe(b.storageKey);
		expect(feedRead('home', 'did:plc:a')).toBe(a);
	});

	it('discards the shared pre-split state instead of handing it to an account', async () => {
		values.set(
			'nagi.feed-read-state.home.v1',
			JSON.stringify({ initialized: true, seen: post('2026-12-01T00:00:00Z') }),
		);
		values.set('nagi.feed-read-state.hashtag.nagi.v1', JSON.stringify({ initialized: true }));
		const { feedRead } = await load();
		const watermark = feedRead('home', 'did:plc:a');
		expect(watermark.initialized).toBe(false);
		expect(values.has('nagi.feed-read-state.home.v1')).toBe(false);
		expect(values.has('nagi.feed-read-state.hashtag.nagi.v1')).toBe(false);
		// 初めて開いたときと同じく、開いた時点の先頭より前は既読になる。
		watermark.openView().advance(post('2026-12-08T00:00:00Z'));
		expect(watermark.openView().isUnread(post('2026-12-05T00:00:00Z'))).toBe(false);
	});

	it('clears only the deleted account on data deletion and stops live instances writing back', async () => {
		const { feedRead, clearFeedReadState } = await load();
		const a = feedRead('home', 'did:plc:a');
		const aTag = feedRead('hashtag.nagi', 'did:plc:a');
		const b = feedRead('home', 'did:plc:b');
		const view = a.openView();
		view.advance(post('2026-12-01T00:00:00Z'));
		aTag.openView().advance(post('2026-12-01T00:00:00Z'));
		b.openView().advance(post('2026-12-01T00:00:00Z'));
		values.set('nagi.feed-read-state.global.v1', '{}');

		clearFeedReadState('did:plc:a');
		expect(values.has(a.storageKey)).toBe(false);
		expect(values.has(aTag.storageKey)).toBe(false);
		expect(values.has('nagi.feed-read-state.global.v1')).toBe(false);
		expect(values.has(b.storageKey)).toBe(true);

		view.advance(post('2026-12-08T00:00:00Z'));
		expect(values.has(a.storageKey)).toBe(false);
		expect(feedRead('home', 'did:plc:a')).not.toBe(a);
	});
});
