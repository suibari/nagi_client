import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const affirmationCard = read('../components/AffirmationCard.svelte');
const detailDialog = read('../components/CardDetailDialog.svelte');
const cardBack = read('../components/CardBack.svelte');
const cardPack = read('../components/CardPack.svelte');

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
		expect(detailDialog).toMatch(/<AffirmationCard[^>]*\sdetail\s[^>]*drawnTier=\{cardTier\}/);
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

	it('地紋・飾り紋・属性の札・ATK/DEFの札・レア度の印・記録の行は、詳細のときだけ描く', () => {
		expect(affirmationCard).toContain('const showDetail = $derived(detail && revealed);');
		for (const className of [
			'detail-pattern',
			'detail-rosette',
			'card-attr-label',
			'stat-plate',
			'rarity-seal',
			'card-record',
		]) {
			const at = affirmationCard.indexOf(`class="${className}"`);
			expect(at, className).toBeGreaterThan(0);
			const guard = affirmationCard.lastIndexOf('{#if showDetail', at);
			expect(guard, className).toBeGreaterThan(0);
		}
	});

	it('未所持のカードには累計の色を付けない', () => {
		expect(affirmationCard).toContain('const tier = $derived(revealed ? drawnTier : undefined);');
		expect(affirmationCard).toContain('data-drawn-tier={tier}');
	});

	it('プリズムは虹色ではなく銀の地の縦の筋', () => {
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

describe('カードの背（CARD-18）', () => {
	it('渦・中央の紋章・二重の内枠を持ち、小さく描くときは枠を落とす', () => {
		expect(cardBack).toContain('class="card-back-vortex"');
		expect(cardBack).toContain('class="card-back-medallion"');
		expect(cardBack).toMatch(/\{#if frame\}[\s\S]*card-back-frame[\s\S]*card-back-corner/);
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
