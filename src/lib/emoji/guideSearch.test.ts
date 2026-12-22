import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getEmojiExplanations, searchEmojis } from '$lib/api/appview';
import type { EmojiView } from '$lib/api/types';
import { emojiExplanations } from './explanations';
import { SEARCH_REQUEST, searchGuideEmojis } from './guideSearch';

vi.mock('$lib/api/appview', () => ({ searchEmojis: vi.fn(), getEmojiExplanations: vi.fn() }));

const emoji = (name: string): EmojiView => ({
	uri: `at://did:plc:maker/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did: 'did:plc:maker',
	name: `:${name}:`,
	url: `/api/emoji-asset/${name}`,
	mediaType: 'image/png',
});
const versions = {
	short: { ja: '短い', en: 'short' },
	long: { ja: '長い', en: 'long' },
};
const search = vi.mocked(searchEmojis);
const explain = vi.mocked(getEmojiExplanations);

describe('searchGuideEmojis (EMOJI-13)', () => {
	beforeEach(() => {
		search.mockReset().mockResolvedValue({ emojis: [emoji('a'), emoji('b')] });
		explain.mockReset().mockResolvedValue({ explanations: [{ uri: emoji('b').uri, ...versions }] });
	});

	it('検索の並びのまま、URIで解説を結び付ける', async () => {
		expect(await searchGuideEmojis(' ねこ ')).toEqual([
			{ emoji: emoji('a'), explanation: undefined },
			{ emoji: emoji('b'), explanation: versions },
		]);
		// Unicode絵文字は求めない。
		expect(search.mock.calls[0][0]).toEqual({
			q: 'ねこ',
			semantic: true,
			limit: SEARCH_REQUEST,
			signal: undefined,
		});
		expect(explain.mock.calls[0][0]).toEqual([emoji('a').uri, emoji('b').uri]);
	});

	it('空の語では問い合わせず、見つからないときは解説を引かない', async () => {
		expect(await searchGuideEmojis('  ')).toEqual([]);
		expect(search).not.toHaveBeenCalled();
		search.mockResolvedValue({ emojis: [] });
		expect(await searchGuideEmojis('ない')).toEqual([]);
		expect(explain).not.toHaveBeenCalled();
	});

	it('解説だけが引けないときは、解説なしで返す', async () => {
		explain.mockRejectedValue(new Error('down'));
		expect((await searchGuideEmojis('ねこ')).map((item) => item.explanation)).toEqual([
			undefined,
			undefined,
		]);
	});

	it('結び付けた解説の短い版を、ホバーの版にも反映する（#480）', async () => {
		emojiExplanations.remember(emoji('a').uri, { ja: '古い', en: 'old' });
		emojiExplanations.remember(emoji('b').uri, { ja: '古い', en: 'old' });
		await searchGuideEmojis('ねこ');
		expect(emojiExplanations.cached(emoji('a').uri)).toBeNull();
		expect(emojiExplanations.cached(emoji('b').uri)).toEqual(versions.short);
	});

	it('解説だけが引けないときは、ホバーの版を消さない', async () => {
		const old = { ja: '古い', en: 'old' };
		emojiExplanations.remember(emoji('b').uri, old);
		explain.mockRejectedValue(new Error('down'));
		await searchGuideEmojis('ねこ');
		expect(emojiExplanations.cached(emoji('b').uri)).toEqual(old);
	});

	it('検索の失敗は投げる', async () => {
		search.mockRejectedValue(new Error('down'));
		await expect(searchGuideEmojis('ねこ')).rejects.toThrow('down');
	});

	it('中断したら解説を引かずに終える', async () => {
		const controller = new AbortController();
		search.mockImplementation(async () => {
			controller.abort();
			return { emojis: [emoji('a')] };
		});
		await expect(searchGuideEmojis('ねこ', controller.signal)).rejects.toThrow();
		expect(explain).not.toHaveBeenCalled();
	});
});
