import { describe, expect, it } from 'vitest';
import type { EmojiGuideItem, EmojiView } from '$lib/api/types';
import { guideSections, POPULAR_SIZE, RECENT_SIZE, shuffled } from './emojiGuide';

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
const names = (items: EmojiGuideItem[]) => items.map((v) => v.emoji.name);
const none = () => false;

describe('guideSections (EMOJI-11)', () => {
	it('新着は新しい順のまま6個、よく使われている絵文字は30個にする', () => {
		const recent = Array.from({ length: 9 }, (_, i) => item(`new${i}`));
		const popular = Array.from({ length: 40 }, (_, i) => item(`pop${i}`));
		const sections = guideSections({ recent, popular }, none);
		expect(sections.recent).toHaveLength(RECENT_SIZE);
		expect(names(sections.recent)).toEqual(names(recent.slice(0, RECENT_SIZE)));
		expect(sections.popular).toHaveLength(POPULAR_SIZE);
	});

	it('よく使われている絵文字は応答の順（使われた順）のままにしない', () => {
		const popular = Array.from({ length: 30 }, (_, i) => item(`pop${i}`));
		let state = 7;
		const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
		const sections = guideSections({ recent: [], popular }, none, random);
		expect(names(sections.popular)).not.toEqual(names(popular));
		expect([...names(sections.popular)].sort()).toEqual([...names(popular)].sort());
	});

	it('ミュート・全体非表示を除き、新着に出した絵文字はよく使われている側に重ねない', () => {
		const sections = guideSections(
			{ recent: [item('a'), item('muted')], popular: [item('a'), item('b'), item('muted')] },
			(e) => e.name === ':muted:',
		);
		expect(names(sections.recent)).toEqual([':a:']);
		expect(names(sections.popular)).toEqual([':b:']);
	});

	it('回数や順位の項目は持ち込まず、欠けた応答でも空にする', () => {
		const raw = { ...item('a'), count: 12, rank: 1 } as EmojiGuideItem;
		const [visible] = guideSections({ recent: [raw] }, none).recent;
		expect(Object.keys(visible).sort()).toEqual(['emoji', 'explanation']);
		expect(guideSections(undefined, none)).toEqual({ recent: [], popular: [] });
	});

	it('shuffled は元の配列を変えない', () => {
		const list = [1, 2, 3, 4];
		shuffled(list);
		expect(list).toEqual([1, 2, 3, 4]);
	});
});
