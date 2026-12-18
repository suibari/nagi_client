import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const affirmationCard = read('../components/AffirmationCard.svelte');
const detailDialog = read('../components/CardDetailDialog.svelte');
const cardBack = read('../components/CardBack.svelte');
const cardPack = read('../components/CardPack.svelte');
const tiltComponent = read('../components/CardTilt.svelte');

// カード面を出す、詳細モーダル以外の場所。ここでは詳細の飾りも累計の色も付けない。
const OTHER_PLACES = [
	'CardNewsList',
	'CardShareBoard',
	'ZenkatsuPlay',
	'ChronicleTimeline',
	'CardCollection',
	'ZenkatsuBoard',
	'ZenkatsuRecordShelf',
];

/** CSS の宣言ブロック（セレクタの直後の { … }）を取り出す。 */
function block(source: string, selector: string): string {
	const start = source.indexOf(`${selector} {`);
	expect(start, selector).toBeGreaterThanOrEqual(0);
	const end = source.indexOf('\n\t}', start);
	return source.slice(start, end);
}

function hexColors(source: string): [number, number, number][] {
	return [...source.matchAll(/#([0-9a-f]{6})\b/gi)].map(([, hex]) => [
		parseInt(hex.slice(0, 2), 16),
		parseInt(hex.slice(2, 4), 16),
		parseInt(hex.slice(4, 6), 16),
	]);
}

describe('詳細モーダルのカード面（CARD-16）', () => {
	it('詳細モーダルだけが detail と累計の色を渡す', () => {
		expect(detailDialog).toMatch(/<AffirmationCard[^>]*\sdetail\s[^>]*drawnTier=\{shownTier\}/);
		expect(detailDialog).toContain('drawnTier(card.rarity, card.drawnTotal)');
		for (const place of OTHER_PLACES) {
			const source = read(`../components/${place}.svelte`);
			const tags = source.match(/<AffirmationCard[\s\S]*?\/>/g) ?? [];
			expect(tags.length, place).toBeGreaterThan(0);
			for (const tag of tags) {
				expect(tag, place).not.toMatch(/\bdetail\b/);
				expect(tag, place).not.toContain('drawnTier');
			}
		}
	});

	it('詳細のときだけ、エッセンスだけ借りた組み立て（名前の札・属性の丸印・効果欄）で描く', () => {
		expect(affirmationCard).toContain('const showDetail = $derived(detail && revealed);');
		const detailStart = affirmationCard.indexOf('{#if revealed && showDetail}');
		const listStart = affirmationCard.indexOf('{:else if revealed}');
		expect(detailStart).toBeGreaterThan(0);
		expect(listStart).toBeGreaterThan(detailStart);
		const detailMarkup = affirmationCard.slice(detailStart, listStart);
		for (const className of [
			'name-plate',
			'attr-seal',
			'rarity-row',
			'rarity-seal',
			'effect-box',
			'effect-race',
			'effect-stats',
			'effect-numbers',
			'detail-emblem',
			'card-record',
		]) {
			expect(detailMarkup, className).toContain(className);
		}
		// 初期のトレカそのものに見える要素（レベルの星の列・真ん中の絵の窓）は置かない。
		expect(affirmationCard).not.toMatch(/level-mark|art-window|window-icon|RARITY_MARKS/);
		const at = (needle: string) => detailMarkup.indexOf(needle);
		expect(at('name-plate')).toBeLessThan(at('rarity-row'));
		expect(at('rarity-row')).toBeLessThan(at('effect-box'));
		// 効果欄は文章のあとに罫線の段を置き、左に番号、右に攻守。
		expect(at('effect-stats')).toBeGreaterThan(at('card-text-body'));
		expect(at('class="card-stamp"')).toBeGreaterThan(at('effect-stats'));
		expect(at('effect-numbers')).toBeGreaterThan(at('class="card-stamp"'));
		expect(affirmationCard.indexOf('class="detail-pattern"')).toBeLessThan(detailStart);
		expect(affirmationCard).toMatch(/\{#if showDetail && !art\}\s*<div class="detail-pattern"/);
	});

	it('一覧の並びは今のまま（種族の段・文章・足元の攻守）', () => {
		const listStart = affirmationCard.indexOf('{:else if revealed}');
		const list = affirmationCard.slice(listStart, affirmationCard.indexOf('{/if}', listStart));
		expect(list).toContain('<span class="card-race">');
		expect(list).toContain('<p class="card-text">{text}</p>');
		expect(list).toContain('<b>ATK</b>/{card.atk} <b>DEF</b>/{card.def}');
		expect(list).not.toMatch(/name-plate|effect-box|rarity-seal/);
	});

	it('枠は属性の色で淡く塗り、外周の縁はレア度で色を変える（N黒・R青・SR紫・UR金・AARだけ虹）', () => {
		const detail = block(affirmationCard, '\t.card.detail');
		expect(detail).toContain('background-image: var(--detail-frame), var(--detail-rim)');
		expect(affirmationCard).toContain('color-mix(in srgb, var(--attr-ink) 30%, #fff)');
		const [n] = hexColors(block(affirmationCard, '\t.card.detail.rarity-n'));
		// N は黒に近い色。
		expect(Math.max(...n)).toBeLessThan(0x50);
		expect(block(affirmationCard, '\t.card.detail.rarity-r')).toContain(
			'--rim-tone: var(--card-rarity-r)',
		);
		expect(block(affirmationCard, '\t.card.detail.rarity-sr')).toContain(
			'--rim-tone: var(--card-rarity-sr)',
		);
		// N・R・SR の縁はレア度の色1色の明暗（白と黒だけを混ぜる）。
		const rim = block(affirmationCard, '\t.card.detail:is(.rarity-n, .rarity-r, .rarity-sr)');
		expect(rim).toContain('var(--rim-tone)');
		expect(hexColors(rim).filter(([r, g, b]) => r || g || b)).toEqual([]);
		expect(block(affirmationCard, '\t.card.detail.rarity-ur')).toContain('var(--card-foil-ur)');
		// 箔の輪の無い N・R は、縁そのものを SR 以上の見た目と同じくらいの太さにする。
		const thick = block(affirmationCard, '\t.card.detail:is(.rarity-n, .rarity-r)');
		expect(thick).toContain('border-width: 10px');
		expect(thick).toContain('calc(0.75rem - 7px)');
	});

	it('効果欄の透かしは、既存の凪のマークを飾りの輪で囲む', () => {
		const at = affirmationCard.indexOf('\t.detail-emblem::after {\n\t\tinset');
		expect(at).toBeGreaterThan(0);
		const emblem = affirmationCard.slice(at, affirmationCard.indexOf('\n\t}', at));
		expect(emblem).toContain("mask: url('/nagi_icon_trans.png')");
		expect(emblem).toContain('background: var(--detail-ink)');
		expect(block(affirmationCard, '\t.detail-emblem::before')).toContain(
			'repeating-conic-gradient',
		);
	});

	it('未所持のカードには累計の色を付けない', () => {
		expect(affirmationCard).toContain('const tier = $derived(revealed ? drawnTier : undefined);');
		expect(affirmationCard).toContain('data-drawn-tier={tier}');
	});

	it('プリズムの印と札の縁は、彩度の低い銀の縦の筋', () => {
		const prism = block(affirmationCard, "\t.card[data-drawn-tier='prism'],\n\t.tier-prism");
		const stripes = prism.slice(prism.indexOf('--tier-stripes'), prism.indexOf('--tier-foil'));
		expect(stripes).toContain('repeating-linear-gradient(\n\t\t\t90deg');
		const colors = hexColors(stripes);
		expect(colors.length).toBeGreaterThanOrEqual(5);
		for (const [r, g, b] of colors) {
			// 銀：彩度がほとんど無い（各色の差が小さい）。
			expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(40);
		}
	});
});

describe('累計の色の読みやすさ（CARD-15）', () => {
	const luminance = ([r, g, b]: [number, number, number]) => {
		const [lr, lg, lb] = [r, g, b].map((c) => {
			const v = c / 255;
			return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
		});
		return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
	};
	// 白い面（#fbfdfd ≒ 白）に対するコントラスト比。
	const contrastOnWhite = (color: [number, number, number]) => 1.05 / (luminance(color) + 0.05);

	for (const tier of ['silver', 'gold', 'red']) {
		it(`${tier} の名前は白い面で読める濃さの色だけで塗り、濃い縁取りを付ける`, () => {
			const selector = `\t.card[data-drawn-tier='${tier}'],\n\t.tier-${tier}`;
			const rules = block(affirmationCard, selector);
			const ink = hexColors(rules.slice(rules.indexOf('--tier-ink'), rules.indexOf('--tier-text')));
			expect(contrastOnWhite(ink[0])).toBeGreaterThanOrEqual(7);
			const text = rules.slice(
				rules.indexOf('--tier-text'),
				rules.indexOf('--tier-', rules.indexOf('--tier-text') + 5),
			);
			const colors = hexColors(text);
			expect(colors.length).toBeGreaterThanOrEqual(5);
			const mean = colors.reduce((sum, c) => sum + contrastOnWhite(c), 0) / colors.length;
			expect(mean).toBeGreaterThanOrEqual(4.5);
			for (const color of colors) expect(contrastOnWhite(color)).toBeGreaterThanOrEqual(2.3);
		});
	}

	it('プリズムの名前は縁文字：濃い縁で白い札の上でも読め、中の明るい銀とも差を保つ', () => {
		const prism = block(affirmationCard, "\t.card[data-drawn-tier='prism'],\n\t.tier-prism");
		const part = (name: string) =>
			prism.slice(prism.indexOf(name), prism.indexOf(';', prism.indexOf(name)));
		const [edge] = hexColors(part('--tier-edge'));
		const chrome = hexColors(part('--tier-chrome'));
		expect(chrome.length).toBeGreaterThanOrEqual(5);
		const contrast = (a: [number, number, number], b: [number, number, number]) => {
			const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
			return (hi + 0.05) / (lo + 0.05);
		};
		expect(contrastOnWhite(edge)).toBeGreaterThanOrEqual(7);
		// 虹は color の合成で色味だけを乗せるので、字の明るさは銀のまま。銀のどの色も縁と比べて読める差。
		for (const c of chrome) expect(contrast(c, edge)).toBeGreaterThanOrEqual(4.5);
		expect(prism).not.toContain('--tier-plate');

		const fill = block(affirmationCard, "\t.card[data-drawn-tier='prism'] .name-fill");
		expect(fill).toContain(
			'background-image: var(--tier-glint), var(--tier-spectrum), var(--tier-chrome)',
		);
		expect(fill).toContain('background-blend-mode: normal, color, normal');
		expect(fill).toContain('var(--foil-gx, 0)');
		// 縁はぼかさない（影は ぼかし 0 の輪だけ）。
		const edgeRule = block(affirmationCard, '\t.name-edge');
		const shadows = [
			...edgeRule.matchAll(/(-?[\d.]+(?:em)?) (-?[\d.]+(?:em)?) (\S+) var\(--tier-edge\)/g),
		];
		expect(shadows.length).toBeGreaterThanOrEqual(8);
		for (const [, , , blur] of shadows) expect(blur).toBe('0');
		expect(affirmationCard).toContain(
			'{#if tier === \'prism\'}<span class="name-edge" aria-hidden="true">{name}</span>{/if}',
		);
	});

	it('字の箔の傾きは、印の付いた名前の要素にだけ直に書く', () => {
		expect(affirmationCard).toContain('<span class="name-fill" data-tilt-foil>{name}</span>');
		expect(tiltComponent).toContain("querySelectorAll<HTMLElement>('[data-tilt-foil]')");
		expect(tiltComponent).toContain("node.style.setProperty('--foil-gx'");
		expect(tiltComponent).not.toMatch(/style:--foil/);
	});

	it('名前はぼかさず、面全体に箔の膜をかけない', () => {
		const name = block(affirmationCard, '\t.card[data-drawn-tier] .name-fill');
		expect(name).toContain('background: var(--tier-text)');
		expect(name).toContain('-webkit-text-stroke');
		expect(name).not.toContain('drop-shadow');
		expect(affirmationCard).not.toMatch(/data-drawn-tier[^{]*\.detail-pattern \{[^}]*tier-stripes/);
	});
});

describe('カードの背（CARD-18）', () => {
	it('控えめにする：渦・楕円の紋章・四隅の飾りを持たず、内枠と輪は小さく描くとき落とす', () => {
		expect(cardBack).not.toMatch(/vortex|medallion|corner/);
		expect(cardBack).toMatch(/\{#if frame\}[\s\S]*card-back-frame[\s\S]*card-back-ring/);
	});

	it('地色はテーマのブランド色を引き継ぐ', () => {
		expect(block(cardBack, '\t.card-back')).toContain('var(--brand-gradient)');
	});
});

describe('パック開封（CARD-09）', () => {
	it('パックはレア度を受け取らず、散る粒も毎回同じ', () => {
		const props = cardPack.slice(cardPack.indexOf('$props()') - 400, cardPack.indexOf('$props()'));
		expect(props).not.toContain('rarity');
		expect(cardPack).not.toContain('Math.random');
	});

	it('なぞった幅だけ光が漏れ、開いたら閃光と粒を出す', () => {
		expect(cardPack).toContain('class="pack-leak"');
		expect(cardPack).toMatch(
			/\.pack-leak \{[\s\S]*?clip-path: inset\(-30px calc\(\(1 - var\(--tear\)\) \* 100%\)/,
		);
		expect(cardPack).toMatch(/\{#if opened\}[\s\S]*pack-burst[\s\S]*pack-spark/);
	});

	it('カードは光の柱を背負ってパックから出る', () => {
		expect(detailDialog).toMatch(/\{#if packPhase === 'emerging'\}\s*<div class="emerge-beam"/);
	});
});

describe('開封から即おすそわけ・進化までの通しの見本（/dev/cards）', () => {
	const lab = read('../../routes/dev/cards/DrawSequenceLab.svelte');

	it('せり上がりの尺は本番の詳細モーダルと同じ', () => {
		const dialogMs = detailDialog.match(/const PACK_EMERGE_MS = (\d+);/)?.[1];
		expect(dialogMs).toBeDefined();
		expect(lab).toContain(`const EMERGE_MS = ${dialogMs};`);
		expect(lab).toContain('<CardPack bind:ref={packButton}');
	});

	it('進化は累計の段階表で決め、上がらない回は回さない', () => {
		expect(lab).toContain('drawnTierLevelUp(rarity, total)');
		expect(lab).toMatch(/if \(!levelUp\) \{\s*at\(t, \(\) => \(phase = 'done'\)\);\s*return;/);
	});
});
