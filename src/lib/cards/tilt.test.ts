import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CARD_TILT_MAX_DEG,
	CARD_TILT_REST,
	cardLighting,
	cardSheen,
	CARD_SPARKLE_SPOTS,
	cardSwayAt,
	cardTiltAt,
} from './tilt';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');
const tiltComponent = read('../components/CardTilt.svelte');
const dialog = read('../components/CardDetailDialog.svelte');
const play = read('../components/ZenkatsuPlay.svelte');
const collection = read('../components/CardCollection.svelte');
const affirmationCard = read('../components/AffirmationCard.svelte');
const shareBoard = read('../components/CardShareBoard.svelte');
const tokens = read('../../routes/styles/tokens.css');

const rect = { left: 100, top: 200, width: 200, height: 300 };

describe('card tilt angle (CARD-19)', () => {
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

describe('card sheen by rarity (CARD-19)', () => {
	it('ホロはSR以上で、レア度が上がるほど強い。きらめきはAARだけ', () => {
		expect(cardSheen('N')).toEqual({ holo: 'none', sparkle: 0 });
		expect(cardSheen('R')).toEqual({ holo: 'none', sparkle: 0 });
		expect(cardSheen('SR')).toEqual({ holo: 'soft', sparkle: 4 });
		expect(cardSheen('UR')).toEqual({ holo: 'strong', sparkle: 7 });
		expect(cardSheen('AAR')).toEqual({ holo: 'prism', sparkle: 12 });
		expect(CARD_SPARKLE_SPOTS.length).toBeGreaterThanOrEqual(cardSheen('AAR').sparkle);
		// きらめきは文字に重ならないよう縁（外側1割）に置く。
		for (const { x, y } of CARD_SPARKLE_SPOTS) {
			expect(Math.min(x, 100 - x, y, 100 - y)).toBeLessThanOrEqual(10);
		}
	});
});

describe('card tilt placement (CARD-19)', () => {
	it('詳細・ドローのダイアログでは表を見せてから傾けられる', () => {
		expect(dialog).toContain('<CardTilt');
		// 段階が上がるときの回転中（CARD-15）は傾けない。
		expect(dialog).toContain("interactive={revealed && afterPhase !== 'spin'}");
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

const translate = (t: string) => {
	const m = t.match(/translateX?\((-?[\d.]+)(?:px|%)(?:, (-?[\d.]+)(?:px|%))?\)/);
	if (!m) throw new Error(t);
	return { x: Number(m[1]), y: Number(m[2] ?? 0) };
};

describe('card lighting follows the tilt (CARD-19)', () => {
	it('正面では影は真下、光は中央', () => {
		const light = cardLighting(CARD_TILT_REST);
		expect(translate(light.shadow).x).toBe(0);
		expect(translate(light.shadow).y).toBeGreaterThan(0);
		expect(translate(light.glare)).toEqual({ x: 0, y: 0 });
	});

	it('指の側へ光と箔、反対側へ影と厚みがずれる', () => {
		const rightTop = cardLighting(cardTiltAt(rect, 300, 200));
		const leftBottom = cardLighting(cardTiltAt(rect, 100, 500));
		expect(translate(rightTop.glare).x).toBeGreaterThan(0);
		expect(translate(rightTop.foilSpot).y).toBeLessThan(0);
		expect(translate(rightTop.shadow).x).toBeLessThan(0);
		expect(translate(rightTop.edge).x).toBeLessThan(0);
		expect(translate(leftBottom.shadow).x).toBeGreaterThan(0);
		expect(translate(leftBottom.shadow).y).toBeLessThan(translate(rightTop.shadow).y);
	});

	it('字の箔へ渡す光源の向きは指の側を指し、中央では0', () => {
		expect(cardLighting(CARD_TILT_REST).foilText).toEqual({ gx: 0, gy: 0 });
		const rightTop = cardLighting(cardTiltAt(rect, 300, 200)).foilText;
		expect(rightTop.gx).toBeGreaterThan(0);
		expect(rightTop.gy).toBeLessThan(0);
	});

	it('虹は AAR だけ：SR・UR の箔ときらめきはレア度の色1色', () => {
		const mono = tiltComponent.slice(
			tiltComponent.indexOf('\t.foil-soft .foil-band,'),
			tiltComponent.indexOf('\t/* 文字の上で膜に見えない'),
		);
		expect(mono).toContain('.frame-foil.foil-strong .frame-band');
		expect(mono).toContain('var(--edge-tone)');
		// 白と黒以外の色を直に書かない（色はレア度の色から混ぜて作る）。
		const hex = [...mono.matchAll(/#([0-9a-f]{3,6})\b/gi)].map(([, h]) => h.toLowerCase());
		for (const h of hex) expect(['000', 'fff', '000000', 'ffffff']).toContain(h);
		expect(mono).toContain('.tilt-wrap:not(.rarity-aar) .spark');
	});

	it('光の層は transform だけで動かす', () => {
		expect(tiltComponent).toContain('style:transform={light.shadow}');
		expect(tiltComponent).toContain('style:transform={light.edge}');
		expect(tiltComponent).toContain('style:transform={light.foilSpot}');
		expect(tiltComponent).not.toMatch(/style:--/);
	});

	it('揺らしても傾けるだけの範囲に収まる', () => {
		for (let t = 0; t < 10_000; t += 250) {
			const s = cardSwayAt(t);
			expect(Math.abs(s.rx)).toBeLessThanOrEqual(CARD_TILT_MAX_DEG);
			expect(Math.abs(s.ry)).toBeLessThanOrEqual(CARD_TILT_MAX_DEG);
		}
	});
});

describe('foil is partial, not a full-face rainbow (CARD-19)', () => {
	it('箔は指の側の一部分だけを残すマスクの中で光る', () => {
		expect(tiltComponent).toMatch(/\.foil-spot \{[^}]*mask-image: radial-gradient\(closest-side/);
		expect(tiltComponent).toMatch(/\.foil-soft \{[^}]*--foil-rest: 0;/);
	});
});

describe('card face is white regardless of theme (CARD-12)', () => {
	const block = (selector: string) => {
		const start = tokens.indexOf(`${selector} {`);
		return tokens.slice(start, tokens.indexOf('}', start));
	};
	const value = (css: string, name: string) => css.match(new RegExp(`${name}: ([^;]+);`))?.[1];
	const paper = block('.card-paper');
	const root = block(":root[data-theme='light']");

	it('カード部品は紙のトークンを持つ', () => {
		expect(affirmationCard).toContain('class="card card-paper ');
		expect(shareBoard).toContain('flyer card-paper rarity-');
		expect(tiltComponent).toContain('class="tilt-wrap card-paper');
	});

	it('紙の値はライトテーマのカードと同じで、ダークの値を使わない', () => {
		for (const name of [
			'--card-face',
			'--card-face-band',
			'--card-ink',
			'--card-ink-muted',
			'--card-rarity-n',
			'--card-rarity-aar',
			'--card-line-art-filter',
			'--card-attr-light',
		]) {
			expect(value(paper, name), name).toBe(value(root, name));
		}
		expect(paper).toContain('color-scheme: light;');
	});

	it('未所持の空き枠はテーマに合わせたままにする', () => {
		expect(paper).not.toContain('--card-locked');
	});
});
