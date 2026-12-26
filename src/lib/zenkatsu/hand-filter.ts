import type { CardAttribute, CardView, ZenkatsuPlayableCard } from '$lib/api/types';

export type HandEntry = { p: ZenkatsuPlayableCard; card: CardView };
export type HandRarity = 'N' | 'R' | 'SR+';
export type HandFilter = {
	attribute?: CardAttribute;
	rarity?: HandRarity;
	/** カードの段。記念日カードは ANNIVERSARY_VOLUME。 */
	volume?: number;
	availableOnly?: boolean;
};

export const ANNIVERSARY_VOLUME = 0;
export const HAND_RARITIES: HandRarity[] = ['N', 'R', 'SR+'];
const ATTRIBUTES: CardAttribute[] = ['light', 'dark', 'fire', 'water', 'wind', 'earth'];

export const handKey = (c: { volume: number; id: number }) => `${c.volume}:${c.id}`;

const rarityGroup = ({ rarity }: CardView): HandRarity =>
	rarity === 'N' || rarity === 'R' ? rarity : 'SR+';

export function matchesHandFilter({ p, card }: HandEntry, filter: HandFilter): boolean {
	return (
		(filter.attribute === undefined || card.attribute === filter.attribute) &&
		(filter.rarity === undefined || rarityGroup(card) === filter.rarity) &&
		(filter.volume === undefined || card.volume === filter.volume) &&
		(!filter.availableOnly || p.available > 0)
	);
}

export const isFiltering = (filter: HandFilter) =>
	filter.attribute !== undefined ||
	filter.rarity !== undefined ||
	filter.volume !== undefined ||
	!!filter.availableOnly;

/** 同じ軸の値を選び直す。選んでいる値をもう一度渡すと外れる。 */
export function toggleHandFilter<K extends keyof HandFilter>(
	filter: HandFilter,
	axis: K,
	value: NonNullable<HandFilter[K]>,
): HandFilter {
	return { ...filter, [axis]: filter[axis] === value ? undefined : value };
}

/** CARD-20 の並び。同じ組の中は渡された順（図鑑の順）を保つ。 */
export function sortHand(hand: HandEntry[], tailwind?: string): HandEntry[] {
	const rank = ({ p, card }: HandEntry) => {
		const own = p.trial ? 1 : 0;
		if (p.available < 1) return 4 + own;
		return (card.attribute === tailwind ? 0 : 2) + own;
	};
	return [...hand].sort((a, b) => rank(a) - rank(b));
}

export function orderedAttributes(tailwind?: string): CardAttribute[] {
	return [...ATTRIBUTES].sort((a, b) => Number(b === tailwind) - Number(a === tailwind));
}

/** 絞り込みに出すパック。通常のパックが2種類そろうまでは空。記念日は最後に置く。 */
export function handVolumes(hand: HandEntry[]): number[] {
	const volumes = [...new Set(hand.map(({ card }) => card.volume))].sort((a, b) => a - b);
	const regular = volumes.filter((v) => v !== ANNIVERSARY_VOLUME);
	if (regular.length < 2) return [];
	return volumes.includes(ANNIVERSARY_VOLUME) ? [...regular, ANNIVERSARY_VOLUME] : regular;
}
