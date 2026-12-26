import { describe, expect, it } from 'vitest';
import type { CardAttribute, CardRarity, CardView } from '$lib/api/types';
import {
	ANNIVERSARY_VOLUME,
	handVolumes,
	isFiltering,
	matchesHandFilter,
	orderedAttributes,
	sortHand,
	toggleHandFilter,
	type HandEntry,
	type HandFilter,
} from './hand-filter';

function entry(
	id: number,
	attribute: CardAttribute,
	rarity: CardRarity,
	extra: { volume?: number; available?: number; trial?: boolean } = {},
): HandEntry {
	const { volume = 1, available = 1, trial } = extra;
	return {
		p: { volume, id, available, ...(trial ? { trial } : {}) },
		card: { volume, id, attribute, rarity } as CardView,
	};
}
const ids = (hand: HandEntry[]) => hand.map((e) => e.card.id);
const filtered = (hand: HandEntry[], filter: HandFilter) =>
	ids(hand.filter((e) => matchesHandFilter(e, filter)));

describe('手札の絞り込み（CARD-20）', () => {
	const hand = [
		entry(1, 'wind', 'N'),
		entry(2, 'wind', 'R', { available: 0 }),
		entry(3, 'water', 'R', { volume: 2 }),
		entry(4, 'wind', 'SR', { volume: 2 }),
		entry(5, 'fire', 'AAR'),
		entry(202614, 'wind', 'UR', { volume: ANNIVERSARY_VOLUME }),
	];

	it('条件が無ければすべて出す', () => {
		expect(filtered(hand, {})).toEqual(ids(hand));
		expect(isFiltering({})).toBe(false);
	});

	it('軸どうしは「かつ」で絞り込む', () => {
		expect(filtered(hand, { attribute: 'wind' })).toEqual([1, 2, 4, 202614]);
		expect(filtered(hand, { attribute: 'wind', rarity: 'R' })).toEqual([2]);
		expect(filtered(hand, { attribute: 'wind', rarity: 'R', availableOnly: true })).toEqual([]);
		expect(filtered(hand, { attribute: 'wind', volume: 2 })).toEqual([4]);
	});

	it('SR以上に SR・UR・AAR と記念日カードを含める', () => {
		expect(filtered(hand, { rarity: 'SR+' })).toEqual([4, 5, 202614]);
		expect(filtered(hand, { rarity: 'N' })).toEqual([1]);
	});

	it('記念日カードをパックの条件で選べる', () => {
		expect(filtered(hand, { volume: ANNIVERSARY_VOLUME })).toEqual([202614]);
		expect(isFiltering({ volume: ANNIVERSARY_VOLUME })).toBe(true);
	});

	it('同じ軸は選び直しになり、もう一度選ぶと外れる', () => {
		const wind = toggleHandFilter({ rarity: 'R' }, 'attribute', 'wind');
		const water = toggleHandFilter(wind, 'attribute', 'water');
		expect(water).toEqual({ rarity: 'R', attribute: 'water' });
		const cleared = toggleHandFilter(water, 'attribute', 'water');
		expect(cleared.attribute).toBeUndefined();
		expect(cleared.rarity).toBe('R');
		const usable = toggleHandFilter({}, 'availableOnly', true);
		expect(isFiltering(usable)).toBe(true);
		expect(isFiltering(toggleHandFilter(usable, 'availableOnly', true))).toBe(false);
	});
});

describe('手札の並び（CARD-20）', () => {
	it('出せる、おすすめ属性、自分のカード、おためしの順に並べる', () => {
		const hand = [
			entry(1, 'wind', 'N', { available: 0 }),
			entry(2, 'fire', 'N', { trial: true }),
			entry(3, 'fire', 'N'),
			entry(4, 'wind', 'N', { trial: true }),
			entry(5, 'wind', 'N'),
			entry(6, 'fire', 'N', { available: 0, trial: true }),
			entry(7, 'fire', 'N', { available: 0 }),
			entry(8, 'wind', 'R'),
		];
		expect(ids(sortHand(hand, 'wind'))).toEqual([5, 8, 4, 3, 2, 1, 7, 6]);
		expect(ids(hand)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
	});

	it('おすすめ属性が分からなくても、ほかの順は保つ', () => {
		const hand = [entry(1, 'fire', 'N', { available: 0 }), entry(2, 'wind', 'N')];
		expect(ids(sortHand(hand, undefined))).toEqual([2, 1]);
	});

	it('おすすめ属性の条件を先頭に置く', () => {
		expect(orderedAttributes('wind')).toEqual(['wind', 'light', 'dark', 'fire', 'water', 'earth']);
		expect(orderedAttributes('unknown')).toEqual([
			'light',
			'dark',
			'fire',
			'water',
			'wind',
			'earth',
		]);
	});
});

describe('パックの条件（CARD-20）', () => {
	const vol1 = entry(1, 'wind', 'N');
	const vol2 = entry(1, 'wind', 'N', { volume: 2 });
	const anniversary = entry(202614, 'earth', 'UR', { volume: ANNIVERSARY_VOLUME });

	it('通常のパックが1種類なら、記念日カードがあっても出さない', () => {
		expect(handVolumes([])).toEqual([]);
		expect(handVolumes([vol1])).toEqual([]);
		expect(handVolumes([anniversary, vol1])).toEqual([]);
	});

	it('2種類以上なら、手札にあるパックと記念日を並べる', () => {
		expect(handVolumes([vol2, vol1])).toEqual([1, 2]);
		expect(handVolumes([anniversary, vol2, vol1])).toEqual([1, 2, ANNIVERSARY_VOLUME]);
	});
});
