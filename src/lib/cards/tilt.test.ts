import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARD_TILT_MAX_DEG, CARD_TILT_REST, cardSheen, cardTiltAt } from './tilt';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const tiltComponent = read('../components/CardTilt.svelte');
const dialog = read('../components/CardDetailDialog.svelte');
const play = read('../components/ZenkatsuPlay.svelte');
const collection = read('../components/CardCollection.svelte');

const rect = { left: 100, top: 200, width: 200, height: 300 };

describe('card tilt angle (CARD-11)', () => {
	it('中央では傾かない', () => {
		expect(cardTiltAt(rect, 200, 350)).toEqual(CARD_TILT_REST);
	});

	it('右上を指すと右が奥・上が奥へ倒れ、最大角で止まる', () => {
		expect(cardTiltAt(rect, 300, 200)).toEqual({
			rx: CARD_TILT_MAX_DEG,
			ry: CARD_TILT_MAX_DEG,
			mx: 100,
			my: 0,
		});
		expect(cardTiltAt(rect, 9999, -9999)).toEqual(cardTiltAt(rect, 300, 200));
	});

	it('左下は逆向きに倒れる', () => {
		expect(cardTiltAt(rect, 100, 500)).toEqual({
			rx: -CARD_TILT_MAX_DEG,
			ry: -CARD_TILT_MAX_DEG,
			mx: 0,
			my: 100,
		});
	});

	it('大きさの無い矩形では傾けない', () => {
		expect(cardTiltAt({ left: 0, top: 0, width: 0, height: 0 }, 10, 10)).toEqual(CARD_TILT_REST);
	});

	it('傾けるだけで、裏返すほど回さない', () => {
		expect(CARD_TILT_MAX_DEG).toBeLessThan(30);
	});
});

describe('card sheen by rarity (CARD-11)', () => {
	it('ホロはSR以上で、レア度が上がるほど強い。きらめきはAARだけ', () => {
		expect(cardSheen('N')).toEqual({ holo: 'none', sparkle: false });
		expect(cardSheen('R')).toEqual({ holo: 'none', sparkle: false });
		expect(cardSheen('SR')).toEqual({ holo: 'soft', sparkle: false });
		expect(cardSheen('UR')).toEqual({ holo: 'strong', sparkle: false });
		expect(cardSheen('AAR')).toEqual({ holo: 'prism', sparkle: true });
	});
});

describe('card tilt placement (CARD-11)', () => {
	it('詳細・ドローのダイアログでは表を見せてから傾けられる', () => {
		expect(dialog).toContain('<CardTilt');
		expect(dialog).toContain('interactive={revealed}');
		expect(dialog).toContain('rarity={card.owned || revealUnowned ? card.rarity : undefined}');
	});

	it('ゼンカツはカットインで揺らし、総評の札は傾けられる。手札では使わない', () => {
		expect(play).toContain('<CardTilt rarity={card.rarity} interactive={false} sway>');
		expect(play).toContain('<CardTilt rarity={card.rarity}>');
		expect(play.match(/<CardTilt/g)).toHaveLength(2);
	});

	it('図鑑の一覧では使わない', () => {
		expect(collection).not.toContain('CardTilt');
	});

	it('縦のスクロールを妨げず、動きを減らす設定では傾けない', () => {
		expect(tiltComponent).toContain('touch-action: pan-y;');
		expect(tiltComponent).toContain('const canTilt = $derived(interactive && !reduceMotion);');
		expect(tiltComponent).toMatch(
			/@media \(prefers-reduced-motion: reduce\) \{\s*\.tilt \{\s*transform: none;/,
		);
	});
});
