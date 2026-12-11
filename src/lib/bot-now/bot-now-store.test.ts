import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getBotSprite = vi.fn();
vi.mock('$lib/api/appview', () => ({ getBotSprite: () => getBotSprite() }));

type FakeQuery = {
	media: string;
	matches: boolean;
	listeners: Set<() => void>;
	addEventListener: (type: string, fn: () => void) => void;
	removeEventListener: (type: string, fn: () => void) => void;
};

const sprite = (id: number) => ({
	id,
	status: 'Study',
	image: 'data:image/png;base64,iVBORw0KGgo=',
	width: 128,
	height: 128,
	updatedAt: '2026-12-08T08:40:08.633Z',
});

let width = 390;
let queries: FakeQuery[] = [];

function matches(media: string) {
	const min = media.match(/min-width: (\d+)px/);
	const max = media.match(/max-width: (\d+)px/);
	return (!min || width >= Number(min[1])) && (!max || width <= Number(max[1]));
}

function resize(next: number) {
	width = next;
	for (const query of queries) {
		const now = matches(query.media);
		if (now === query.matches) continue;
		query.matches = now;
		for (const fn of query.listeners) fn();
	}
}

async function loadStore() {
	vi.resetModules();
	return (await import('./bot-now.svelte')).botNow;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
	width = 390;
	queries = [];
	getBotSprite.mockReset();
	vi.stubGlobal('matchMedia', (media: string) => {
		const query: FakeQuery = {
			media,
			matches: matches(media),
			listeners: new Set(),
			addEventListener: (_type, fn) => query.listeners.add(fn),
			removeEventListener: (_type, fn) => query.listeners.delete(fn),
		};
		queries.push(query);
		return query;
	});
	vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
	vi.stubGlobal('document', {
		visibilityState: 'visible',
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('botNow store', () => {
	it('fetches once for the visible view and shares the result', async () => {
		getBotSprite.mockResolvedValue({ sprite: sprite(1) });
		const botNow = await loadStore();
		const wide = vi.fn();
		const narrow = vi.fn();
		const stopWide = botNow.watch('(min-width: 1180px)', wide);
		const stopNarrow = botNow.watch('(max-width: 1179px)', narrow);
		await flush();
		expect(getBotSprite).toHaveBeenCalledTimes(1);
		expect(wide).toHaveBeenLastCalledWith(false);
		expect(narrow).toHaveBeenLastCalledWith(true);
		expect(botNow.sprite?.id).toBe(1);
		expect(botNow.settled).toBe(true);

		resize(1280);
		await flush();
		expect(wide).toHaveBeenLastCalledWith(true);
		expect(narrow).toHaveBeenLastCalledWith(false);
		expect(getBotSprite).toHaveBeenCalledTimes(1);
		stopWide();
		stopNarrow();
	});

	it('does not fetch while no view is visible', async () => {
		getBotSprite.mockResolvedValue({ sprite: sprite(1) });
		const botNow = await loadStore();
		const stop = botNow.watch('(min-width: 1180px)', () => {});
		await flush();
		expect(getBotSprite).not.toHaveBeenCalled();
		expect(botNow.settled).toBe(false);

		resize(1280);
		await flush();
		expect(getBotSprite).toHaveBeenCalledTimes(1);
		expect(botNow.sprite?.id).toBe(1);
		stop();
	});

	it('settles without a sprite when the first fetch fails, and keeps the sprite on a failed refetch', async () => {
		vi.useFakeTimers();
		getBotSprite.mockRejectedValueOnce(new Error('404'));
		const botNow = await loadStore();
		const stop = botNow.watch('(max-width: 1179px)', () => {});
		await vi.advanceTimersByTimeAsync(0);
		expect(botNow.settled).toBe(true);
		expect(botNow.sprite).toBeUndefined();

		getBotSprite.mockResolvedValueOnce({ sprite: sprite(2) });
		await vi.advanceTimersByTimeAsync(5 * 60_000);
		expect(botNow.sprite?.id).toBe(2);

		getBotSprite.mockRejectedValueOnce(new Error('offline'));
		await vi.advanceTimersByTimeAsync(5 * 60_000);
		expect(botNow.sprite?.id).toBe(2);
		expect(getBotSprite).toHaveBeenCalledTimes(3);
		stop();
	});

	it('stops polling after the last view goes away', async () => {
		vi.useFakeTimers();
		getBotSprite.mockResolvedValue({ sprite: sprite(1) });
		const botNow = await loadStore();
		const stop = botNow.watch('(max-width: 1179px)', () => {});
		await vi.advanceTimersByTimeAsync(0);
		stop();
		await vi.advanceTimersByTimeAsync(15 * 60_000);
		expect(getBotSprite).toHaveBeenCalledTimes(1);
	});
});
