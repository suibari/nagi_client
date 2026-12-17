import type { CardRarity } from '$lib/api/types';

/** 詳細モーダルの見栄え案（試作）。current は今の AffirmationCard。 */
export type Look = 'current' | 'a' | 'b' | 'c';
export const LOOKS: readonly Look[] = ['current', 'a', 'b', 'c'];

/** 累計枚数の色の段階（#426 の DrawnTier と同じ並び）。 */
export type Tier = 'silver' | 'gold' | 'red' | 'prism';
export const TIERS: readonly Tier[] = ['silver', 'gold', 'red', 'prism'];
export const TIER_LABEL: Record<Tier, string> = {
	silver: '銀',
	gold: '金',
	red: '赤',
	prism: 'プリズム',
};

/** オーナー決定（#421、2026-12-17）の段階表。#426 の DRAWN_TIER_THRESHOLDS と同じ値。 */
const THRESHOLDS: Record<CardRarity, readonly number[]> = {
	N: [4, 8, 16, 32],
	R: [4, 8, 16, 32],
	SR: [2, 4, 8, 16],
	UR: [2, 4, 8, 16],
	AAR: [2, 3, 4, 5],
};

export type LookRecord = {
	firstDate: string;
	total: number;
	next?: { tier: Tier; remaining: number };
	combos: string[];
};

export function tierOf(rarity: CardRarity, total: number): Tier | undefined {
	let tier: Tier | undefined;
	THRESHOLDS[rarity].forEach((at, i) => {
		if (total >= at) tier = TIERS[i];
	});
	return tier;
}

/** その段階にちょうど届く枚数（見本の累計に使う）。 */
export function totalFor(rarity: CardRarity, tier: Tier | undefined): number {
	if (!tier) return 1;
	return THRESHOLDS[rarity][TIERS.indexOf(tier)] + 1;
}

export function nextOf(rarity: CardRarity, total: number): LookRecord['next'] {
	const index = THRESHOLDS[rarity].findIndex((at) => total < at);
	if (index < 0) return undefined;
	return { tier: TIERS[index], remaining: THRESHOLDS[rarity][index] - total };
}
