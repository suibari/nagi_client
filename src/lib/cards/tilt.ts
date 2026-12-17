import type { CardRarity } from '$lib/api/types';

/** 中央から端までで傾く最大角度（度）。 */
export const CARD_TILT_MAX_DEG = 12;

export type CardTilt = {
	/** X軸まわりの回転（度）。上を指すと奥へ倒れる。 */
	rx: number;
	/** Y軸まわりの回転（度）。 */
	ry: number;
	/** 指の位置（%）。光の中心とホロの帯の位置に使う。 */
	mx: number;
	my: number;
};

export const CARD_TILT_REST: CardTilt = { rx: 0, ry: 0, mx: 50, my: 50 };

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);

/** カードの矩形と指の位置から傾きを求める。カードの外は端の値で止める。 */
export function cardTiltAt(
	rect: { left: number; top: number; width: number; height: number },
	clientX: number,
	clientY: number,
	maxDeg = CARD_TILT_MAX_DEG,
): CardTilt {
	if (!(rect.width > 0) || !(rect.height > 0)) return CARD_TILT_REST;
	const px = clamp01((clientX - rect.left) / rect.width);
	const py = clamp01((clientY - rect.top) / rect.height);
	return {
		rx: round((0.5 - py) * 2 * maxDeg),
		ry: round((px - 0.5) * 2 * maxDeg),
		mx: round(px * 100),
		my: round(py * 100),
	};
}

function round(v: number): number {
	const r = Math.round(v * 100) / 100;
	return Object.is(r, -0) ? 0 : r;
}

/**
 * 傾きに合わせて動かす層の transform（CARD-11）。指の位置を光源とみなし、
 * 光・縁の光・箔の光る場所は指の側へ、落ち影と板の厚みは反対側へずらす。
 * どれも transform だけで動かし、毎フレームの描き直しを避ける。
 */
export type CardLighting = {
	/** 机に落ちる影。カードの外（傾かない層）に置く。 */
	shadow: string;
	/** 板の厚み。カードの裏に1枚重ね、縁からのぞかせる。 */
	edge: string;
	/** 光と縁の光。2倍の大きさの板を動かす。 */
	glare: string;
	/** 箔が光る場所。2倍の大きさの板を動かす。 */
	foilSpot: string;
	/** 光る場所の中で虹の帯を流す。光る場所より速く動かし、角度で色が変わって見せる。 */
	foilBand: string;
	/** 字の箔に渡す光源の向き（-1〜1）。字は transform で動かせないので、背景の位置に使う。 */
	foilText: { gx: number; gy: number };
};

export function cardLighting({ mx, my }: Pick<CardTilt, 'mx' | 'my'>): CardLighting {
	const gx = round((mx - 50) / 50);
	const gy = round((my - 50) / 50);
	const px = (v: number) => `${round(v)}px`;
	const pct = (v: number) => `${round(v)}%`;
	return {
		shadow: `translate(${px(-gx * 12)}, ${px(14 - gy * 8)})`,
		edge: `translate(${px(-gx * 2.5)}, ${px(2.5 - gy * 1.5)})`,
		glare: `translate(${pct(gx * 25)}, ${pct(gy * 25)})`,
		foilSpot: `translate(${pct(gx * 25)}, ${pct(gy * 25)})`,
		foilBand: `translateX(${pct(-(gx * 22 + gy * 12))})`,
		foilText: { gx, gy },
	};
}

/** カットインで揺らすときの傾き。t はミリ秒。5秒で1往復する。 */
export function cardSwayAt(t: number): CardTilt {
	const phase = (t / 5000) * Math.PI * 2;
	const sx = Math.sin(phase);
	const sy = Math.sin(phase * 0.5 + 1);
	return {
		rx: round(-sy * 5),
		ry: round(sx * 9),
		mx: round(50 + sx * 38),
		my: round(50 + sy * 30),
	};
}

/**
 * レア度ごとの箔の強さ（CARD-11）。
 * 光・縁の光・厚み・影は全レア度。箔（縁のホロと指の側の光）ときらめきの数は、SR以上で上がるほど強く多い。
 */
export type CardSheen = { holo: 'none' | 'soft' | 'strong' | 'prism'; sparkle: number };

/**
 * きらめきの位置（カードに対する%）。文字に重ならないよう縁に沿って置く。
 * 先頭から sparkle の数だけ使うので、少ないレア度でも四辺に散るよう順番を混ぜている。
 */
export const CARD_SPARKLE_SPOTS: readonly { x: number; y: number }[] = [
	{ x: 6, y: 12 },
	{ x: 94, y: 30 },
	{ x: 8, y: 78 },
	{ x: 90, y: 92 },
	{ x: 52, y: 2.5 },
	{ x: 96, y: 62 },
	{ x: 3.5, y: 46 },
	{ x: 30, y: 97.5 },
	{ x: 76, y: 3 },
	{ x: 4, y: 94 },
	{ x: 95, y: 8 },
	{ x: 64, y: 97.5 },
];

export function cardSheen(rarity: CardRarity): CardSheen {
	switch (rarity) {
		case 'SR':
			return { holo: 'soft', sparkle: 4 };
		case 'UR':
			return { holo: 'strong', sparkle: 7 };
		case 'AAR':
			return { holo: 'prism', sparkle: 12 };
		default:
			return { holo: 'none', sparkle: 0 };
	}
}
