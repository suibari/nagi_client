import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// THEME-01: tokens.css の配色ごとのコントラスト範囲を検証する。
const css = readFileSync(resolve(process.cwd(), 'src/routes/styles/tokens.css'), 'utf8');
const palettes = ['bot-mint', 'latte-pink', 'kotomi-orange', 'morpho-blue', 'simple'];

function block(selector: string): string {
	// ダークの明示指定は共通の上書き用に選択子の並びにも現れるため、最後の定義を使う。
	const start = css.lastIndexOf(`${selector} {`);
	if (start < 0) throw new Error(`missing block: ${selector}`);
	return css.slice(start, css.indexOf('}', start));
}

function token(source: string, name: string): string {
	const match = source.match(new RegExp(`--theme-${name}:\\s*(#[0-9a-f]{6});`, 'i'));
	if (!match) throw new Error(`missing token: ${name}`);
	return match[1];
}

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const v = parseInt(hex.slice(i, i + 2), 16) / 255;
		return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

function isNeutral(hex: string): boolean {
	return hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7);
}

const variants = palettes.flatMap((palette) => [
	{ name: `${palette} light`, palette, selector: `:root[data-palette='${palette}']` },
	{
		name: `${palette} dark`,
		palette,
		selector: `:root[data-palette='${palette}'][data-theme='dark']`,
	},
	{
		name: `${palette} system dark`,
		palette,
		selector: `\t:root[data-palette='${palette}']:not([data-theme])`,
	},
]);

describe('THEME-01 配色のコントラスト', () => {
	it.each(variants)('$name: 本文と補足が範囲に収まる', ({ selector }) => {
		const source = block(selector);
		const surface = token(source, 'surface-1');
		const text = contrast(token(source, 'text'), surface);
		expect(text).toBeGreaterThanOrEqual(10);
		expect(text).toBeLessThanOrEqual(12.8);
		expect(contrast(token(source, 'text-muted'), surface)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(token(source, 'text-faint'), surface)).toBeGreaterThanOrEqual(4.5);
	});

	it('明示のダークとOS追従のダークが同じ値を持つ', () => {
		for (const palette of palettes) {
			const explicit = block(`:root[data-palette='${palette}'][data-theme='dark']`);
			const system = block(`\t:root[data-palette='${palette}']:not([data-theme])`);
			for (const match of explicit.matchAll(/--theme-([a-z0-9-]+):\s*([^;]+);/g)) {
				expect(system, `${palette} ${match[1]}`).toContain(`--theme-${match[1]}: ${match[2]};`);
			}
		}
	});

	it.each(variants.filter((v) => v.palette === 'simple'))(
		'$name: 無彩色だけを使う',
		({ selector }) => {
			for (const match of block(selector).matchAll(/--theme-[a-z0-9-]+:\s*(#[0-9a-f]{6});/gi)) {
				expect(isNeutral(match[1]), match[0]).toBe(true);
			}
		},
	);
});
