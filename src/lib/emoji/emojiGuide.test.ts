import { describe, expect, it } from 'vitest';
import type { EmojiGuideItem, EmojiView } from '$lib/api/types';
import { GUIDE_SIZE, visibleGuideItems } from './emojiGuide';

const emoji = (name: string): EmojiView =>
	({
		uri: `at://did:plc:maker/blue.moji.collection.item/${name}`,
		cid: `bafy-${name}`,
		did: 'did:plc:maker',
		name: `:${name}:`,
		url: `/api/emoji-asset/${name}`,
		mediaType: 'image/png',
	}) as EmojiView;
const item = (name: string, explained = true): EmojiGuideItem => ({
	emoji: emoji(name),
	...(explained
		? {
				explanation: {
					short: { ja: `${name}`, en: name },
					long: { ja: `${name}のとき`, en: `${name} means` },
				},
			}
		: {}),
});

describe('visibleGuideItems (EMOJI-11)', () => {
	it('ミュート・全体非表示の絵文字を除き、30個にする', () => {
		const items = Array.from({ length: 45 }, (_, i) => item(`e${i}`));
		const hidden = new Set([items[0].emoji.uri, items[3].emoji.uri]);
		const visible = visibleGuideItems(items, (e) => hidden.has(e.uri));
		expect(visible).toHaveLength(GUIDE_SIZE);
		expect(visible.some((v) => hidden.has(v.emoji.uri))).toBe(false);
		expect(visible[0].emoji.name).toBe(':e1:');
	});

	it('解説のある絵文字を先に並べた応答の順を保つ', () => {
		const items = [item('a'), item('b'), item('c', false)];
		expect(visibleGuideItems(items, () => false).map((v) => v.emoji.name)).toEqual([
			':a:',
			':b:',
			':c:',
		]);
	});

	it('回数や順位の項目は持ち込まない', () => {
		const raw = { ...item('a'), count: 12, rank: 1 } as EmojiGuideItem;
		const [visible] = visibleGuideItems([raw], () => false);
		expect(Object.keys(visible).sort()).toEqual(['emoji', 'explanation']);
	});

	it('重なった絵文字は1つにする', () => {
		expect(visibleGuideItems([item('a'), item('a')], () => false)).toHaveLength(1);
	});
});
