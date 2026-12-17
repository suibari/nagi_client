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
 * レア度ごとの表面の光り方（CARD-11）。
 * glare は全レア度、holo はSR以上で上がるほど強く、sparkle はAARだけ。
 */
export type CardSheen = { holo: 'none' | 'soft' | 'strong' | 'prism'; sparkle: boolean };

export function cardSheen(rarity: CardRarity): CardSheen {
	switch (rarity) {
		case 'SR':
			return { holo: 'soft', sparkle: false };
		case 'UR':
			return { holo: 'strong', sparkle: false };
		case 'AAR':
			return { holo: 'prism', sparkle: true };
		default:
			return { holo: 'none', sparkle: false };
	}
}
