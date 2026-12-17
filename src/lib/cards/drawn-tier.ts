import type { CardRarity } from '$lib/api/types';

/** 累計枚数による色の段階（CARD-17）。レア度の光（カード全体）とは別に、名前と絵柄の色を変える。 */
export type DrawnTier = 'silver' | 'gold' | 'red' | 'prism';

export const DRAWN_TIERS: readonly DrawnTier[] = ['silver', 'gold', 'red', 'prism'];

/** 各段階に届く累計枚数。銀・金・赤・プリズムの順。 */
export const DRAWN_TIER_THRESHOLDS: Record<CardRarity, readonly [number, number, number, number]> =
	{
		N: [4, 8, 16, 32],
		R: [4, 8, 16, 32],
		SR: [2, 4, 8, 16],
		UR: [2, 4, 8, 16],
		AAR: [2, 3, 4, 5],
	};

/** 累計枚数の段階。まだどの段階にも届いていなければ undefined。 */
export function drawnTier(rarity: CardRarity, total: number | undefined): DrawnTier | undefined {
	if (!total) return undefined;
	const thresholds = DRAWN_TIER_THRESHOLDS[rarity];
	let tier: DrawnTier | undefined;
	thresholds.forEach((at, i) => {
		if (total >= at) tier = DRAWN_TIERS[i];
	});
	return tier;
}

/** 次の段階と、そこまでの残り枚数。最後の段階に届いていれば undefined。 */
export function nextDrawnTier(
	rarity: CardRarity,
	total: number,
): { tier: DrawnTier; remaining: number } | undefined {
	const thresholds = DRAWN_TIER_THRESHOLDS[rarity];
	const index = thresholds.findIndex((at) => total < at);
	if (index < 0) return undefined;
	return { tier: DRAWN_TIERS[index], remaining: thresholds[index] - total };
}

/**
 * 今引いた1枚で段階が上がったか。上がったなら前後の段階を返す。
 * total は引いた後の累計。
 */
export function drawnTierLevelUp(
	rarity: CardRarity,
	total: number | undefined,
): { from: DrawnTier | undefined; to: DrawnTier } | undefined {
	if (!total) return undefined;
	const to = drawnTier(rarity, total);
	const from = drawnTier(rarity, total - 1);
	return to && to !== from ? { from, to } : undefined;
}
