import type { CardRarity, CardView } from '$lib/api/types';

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

export const LOOK_LABEL: Record<Look, string> = {
	current: '現行',
	a: 'A 表に記録',
	b: 'B 裏返す',
	c: 'C 細部の密度',
};

/** 見本のカード（ゼンカツの見本ページと同じ「ひとやすみの魔法」）。レア度だけ差し替えられる。 */
export function lookCard(rarity: CardRarity = 'SR'): CardView {
	return {
		id: 2,
		volume: 1,
		rarity,
		attribute: 'water',
		atk: 1200,
		def: 1800,
		nameJa: 'ひとやすみの魔法',
		nameEn: 'A moment of rest',
		raceJa: 'もふもふ族',
		raceEn: 'Fluffy',
		textJa: '今日は深呼吸だけでも大丈夫。休む時間も、きみを明日へ連れていく。',
		textEn: 'Every small step counts. Take your time and be kind to yourself.',
		owned: true,
		instanceId: 'mock-look',
		commentJa: '深呼吸、いっしょにしよっか。ひと息ついたきみも、ちゃんとえらいよ。',
		acquiredAt: '2026-10-03T08:12:00+09:00',
	};
}
