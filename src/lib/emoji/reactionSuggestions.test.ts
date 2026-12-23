import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmojiView } from '$lib/api/types';

vi.mock('$lib/api/appview', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/appview')>()),
	suggestEmojis: vi.fn(),
}));

import { ApiRequestError } from '$lib/api/appview';
import { mutes } from '$lib/mute/mutes.svelte';
import { APPVIEW_DID } from '$lib/post/appview-uri';
import {
	isSuggestableReactionUri,
	pickReactionSuggestions,
	ReactionSuggestions,
	SUGGESTION_TTL_MS,
	type ReactionSuggestion,
} from './reactionSuggestions';

const emoji = (name: string, extra: Partial<EmojiView> = {}): EmojiView => ({
	uri: `at://did:plc:maker/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: 'did:plc:maker',
	name: `:${name}:`,
	url: `/api/emoji-asset/${name}`,
	mediaType: 'image/png',
	...extra,
});
const item = (name: string, extra: Partial<EmojiView> = {}): ReactionSuggestion => ({
	emoji: emoji(name, extra),
});
const post = 'at://did:plc:author/com.suibari.nagi.post/3abc';

describe('isSuggestableReactionUri', () => {
	it('accepts Nagi posts (blogs share the collection)', () => {
		expect(isSuggestableReactionUri(post)).toBe(true);
	});
	it('rejects kossori, diaries, Bluesky, standard.site and news', () => {
		expect(isSuggestableReactionUri(`at://${APPVIEW_DID}/com.suibari.nagi.post/3abc`)).toBe(false);
		expect(isSuggestableReactionUri('at://did:plc:a/com.suibari.trilinesat.diary/3abc')).toBe(
			false,
		);
		expect(isSuggestableReactionUri('at://did:plc:a/app.bsky.feed.post/3abc')).toBe(false);
		expect(isSuggestableReactionUri('at://did:plc:a/site.standard.document/3abc')).toBe(false);
		expect(isSuggestableReactionUri('nagi-news:2026-12-22')).toBe(false);
	});
});

describe('pickReactionSuggestions', () => {
	afterEach(() => mutes.clear());
	it('drops own reactions, operator-hidden emoji and duplicates, keeping the order', () => {
		const items = [
			item('neko'),
			item('inu'),
			item('okotta', { operatorHidden: true }),
			item('neko'),
			item('tori'),
		];
		const picked = pickReactionSuggestions(items, new Set([emoji('inu').uri]));
		expect(picked.map(({ emoji }) => emoji.name)).toEqual([':neko:', ':tori:']);
	});
	it('drops muted emoji (EMOJI-07)', () => {
		mutes.contents = [
			{ subjectType: 'emoji', subject: emoji('neko').uri, createdAt: '2026-12-22T00:00:00Z' },
		];
		const picked = pickReactionSuggestions([item('neko'), item('tori')], new Set());
		expect(picked.map(({ emoji }) => emoji.name)).toEqual([':tori:']);
	});
});

describe('ReactionSuggestions', () => {
	const remember = vi.fn();
	beforeEach(() => remember.mockReset());

	it('hides the row without asking while Helper Bot-tan is off (PROFILE-23)', async () => {
		const fetcher = vi.fn().mockResolvedValue({ emojis: [item('neko')] });
		const loader = new ReactionSuggestions(fetcher, { remember }, Date.now, () => false);
		const state = await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] });
		expect(state).toEqual({ kind: 'unavailable' });
		expect(fetcher).not.toHaveBeenCalled();
	});

	it('sends only the URI and a limit that leaves room for exclusions', async () => {
		const fetcher = vi.fn().mockResolvedValue({ emojis: [item('neko')] });
		const loader = new ReactionSuggestions(fetcher, { remember });
		await loader.load({ viewer: 'did:plc:me', uri: post, exclude: ['x', 'y'] });
		// 上限6つ + 除く2つ + 予備5。
		expect(fetcher).toHaveBeenCalledWith({ uri: post, limit: 13 }, undefined);
		expect(Object.keys(fetcher.mock.calls[0][0])).toEqual(['uri', 'limit']);
	});

	it('caps the limit at 20 even with many own reactions', async () => {
		const fetcher = vi.fn().mockResolvedValue({ emojis: [] });
		const loader = new ReactionSuggestions(fetcher, { remember });
		const exclude = Array.from({ length: 15 }, (_, index) => `x${index}`);
		await loader.load({ viewer: 'did:plc:me', uri: post, exclude });
		expect(fetcher).toHaveBeenCalledWith({ uri: post, limit: 20 }, undefined);
	});

	it('remembers explanations so hover popovers do not query them again', async () => {
		const explanation = { ja: 'ねこ。', en: 'Cat.' };
		const fetcher = vi.fn().mockResolvedValue({
			emojis: [{ emoji: emoji('neko'), explanation }, item('inu')],
		});
		const loader = new ReactionSuggestions(fetcher, { remember });
		const state = await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] });
		expect(state.kind).toBe('ready');
		expect(remember).toHaveBeenCalledExactlyOnceWith(emoji('neko').uri, explanation);
	});

	it('reuses the answer for five minutes, applying the latest exclusions', async () => {
		let now = 0;
		const fetcher = vi.fn().mockResolvedValue({ emojis: [item('neko'), item('inu')] });
		const loader = new ReactionSuggestions(fetcher, { remember }, () => now);
		await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] });
		const again = await loader.load({
			viewer: 'did:plc:me',
			uri: post,
			exclude: [emoji('neko').uri],
		});
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(again).toEqual({ kind: 'ready', items: [item('inu')] });
		now = SUGGESTION_TTL_MS;
		await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] });
		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('treats a hidden post as no suggestions', async () => {
		const fetcher = vi
			.fn()
			.mockRejectedValue(new ApiRequestError(404, 'NotFound', 'Post not found'));
		const loader = new ReactionSuggestions(fetcher, { remember });
		expect(await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] })).toEqual({
			kind: 'ready',
			items: [],
		});
	});

	it('hides the row when the API is missing or the session lacks the scope (API-38)', async () => {
		for (const error of [
			new ApiRequestError(404, 'not_found', 'Not found'),
			new ApiRequestError(501, 'MethodNotImplemented', 'Not implemented'),
			new ApiRequestError(401, 'AuthRequired', 'Auth required'),
			new ApiRequestError(403, 'InsufficientScope', 'Missing scope'),
		]) {
			const loader = new ReactionSuggestions(vi.fn().mockRejectedValue(error), { remember });
			expect(await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] })).toEqual({
				kind: 'unavailable',
			});
		}
	});

	it('reports other failures without caching them', async () => {
		const fetcher = vi
			.fn()
			.mockRejectedValueOnce(new ApiRequestError(503, 'UpstreamUnavailable', 'Down'))
			.mockResolvedValueOnce({ emojis: [item('neko')] });
		const loader = new ReactionSuggestions(fetcher, { remember });
		expect(await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] })).toEqual({
			kind: 'failed',
		});
		expect((await loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] })).kind).toBe(
			'ready',
		);
	});

	it('rethrows aborts so a closed palette ignores the answer', async () => {
		const fetcher = vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'));
		const loader = new ReactionSuggestions(fetcher, { remember });
		await expect(loader.load({ viewer: 'did:plc:me', uri: post, exclude: [] })).rejects.toThrow(
			'Aborted',
		);
	});
});
