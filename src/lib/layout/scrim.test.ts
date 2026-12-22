// 静的ソース検査は Vitest の Node 環境で実行する。
// UI-03: ダイアログの外側（スクリム）は共通トークン --scrim に揃える。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const svelteSources = import.meta.glob<string>('/src/**/*.svelte', {
	query: '?raw',
	import: 'default',
	eager: true,
});
// Vitest は CSS の ?raw を空文字にするので、CSS は場所だけを集めて直接読む。
const cssSources = Object.fromEntries(
	Object.keys(import.meta.glob('/src/**/*.css')).map((path): [string, string] => [
		path,
		readFileSync(new URL(`../../..${path}`, import.meta.url), 'utf8'),
	]),
);
const sources: Record<string, string> = { ...svelteSources, ...cssSources };

/**
 * 共通トークンを使わない、意図した例外。キーは `src/` からのパスと選択子。
 * 新しいダイアログの外側をここへ足さない。足すのはオーナーが例外と決めたものだけ。
 */
const allowed: Record<string, string> = {
	// 画像ビューア：写真の色の見え方を保つため、周りをほぼ塗りつぶす。
	'routes/styles/components.css .image-viewer': 'image viewer',
	// ゼンカツのプレイ画面：外側ではなく画面そのもの。
	'lib/components/ZenkatsuPlay.svelte .game': 'zenkatsu play screen',
	'lib/components/ZenkatsuPlay.svelte .game::backdrop': 'zenkatsu play screen',
	// アドベントカレンダー：季節演出の夜空の色。
	'lib/components/AdventCardDialog.svelte .advent-backdrop': 'advent',
	'lib/components/AdventMutedDialog.svelte .advent-backdrop': 'advent',
	'lib/components/AdventLetter.svelte .letter-veil': 'advent',
	// おみくじ：季節演出の茶色。
	'lib/components/seasonal/OmikujiDialog.svelte .backdrop': 'omikuji',
	'lib/components/seasonal/OmikujiShake.svelte .veil': 'omikuji',
	// 透明キャッチャー：外側のクリックを拾うだけ。軽い操作の周りを暗くしない。
	'routes/styles/components.css .reaction-picker-backdrop': 'transparent catcher',
	'lib/components/ContentWarningPicker.svelte .content-warning-backdrop': 'transparent catcher',
	// カードを引く演出の暗転：ダイアログの外側ではなく、透明から黒へ動かす演出の層。
	'lib/components/CardDrawEffects.svelte .draw-blackout': 'card draw effect',
};

function styleOf(path: string, source: string): string {
	const style = path.endsWith('.svelte')
		? [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join('\n')
		: source;
	return style.replace(/\/\*[\s\S]*?\*\//g, '');
}

type ScrimRule = { key: string; background: string };

/** 画面全体を覆う層か、外側を表す名前の規則のうち、背景を指定しているものを集める。 */
function scrimRules(): ScrimRule[] {
	return Object.entries(sources).flatMap(([path, source]) => {
		const file = path.slice('/src/'.length);
		// @media などの入れ子は、中括弧を含まない最も内側の規則だけを拾えば足りる。
		return [...styleOf(path, source).matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(
			([, rawSelector, body]) => {
				const selector = rawSelector.trim().replace(/\s+/g, ' ');
				const background = body
					.match(/(?:^|[;\s])background(?:-color)?\s*:\s*([^;]+)/)?.[1]
					?.trim();
				if (!background) return [];
				const named = /::backdrop|backdrop\b/.test(selector);
				const fullScreen =
					/position:\s*fixed/.test(body) && /(?:^|[;\s])inset:\s*0\s*(?:;|$)/.test(body);
				return named || fullScreen ? [{ key: `${file} ${selector}`, background }] : [];
			},
		);
	});
}

describe('dialog scrim contracts (UI-03)', () => {
	const rules = scrimRules();

	it('defines one translucent scrim token shared by light and dark themes', () => {
		const tokens = sources['/src/routes/styles/tokens.css'];
		expect([...tokens.matchAll(/--scrim:\s*([^;]+);/g)].map((match) => match[1])).toEqual([
			'rgb(0 0 0 / 0.45)',
		]);
	});

	it('paints every dialog backdrop with the scrim token unless it is a listed exception', () => {
		const offenders = rules
			.filter((rule) => rule.background !== 'var(--scrim)' && !(rule.key in allowed))
			.map((rule) => `${rule.key} => ${rule.background}`);
		expect(offenders).toEqual([]);
	});

	it('finds the standard dialogs through this scan', () => {
		const scrimmed = rules
			.filter((rule) => rule.background === 'var(--scrim)')
			.map((rule) => rule.key);
		expect(scrimmed).toEqual(
			expect.arrayContaining([
				'lib/components/PostModalShell.svelte .post-modal-backdrop',
				'lib/components/ReportDialog.svelte .report-backdrop',
				'lib/components/CardDetailDialog.svelte .draw-backdrop',
				'lib/components/shell/MobileNav.svelte .mobile-menu-backdrop',
				'routes/styles/components.css .delete-backdrop',
				'routes/styles/components.css .card-backdrop',
				'lib/components/WelcomeTutorialDialog.svelte .tutorial::backdrop',
			]),
		);
	});

	it('keeps every exception in use', () => {
		const keys = new Set(rules.map((rule) => rule.key));
		expect(Object.keys(allowed).filter((key) => !keys.has(key))).toEqual([]);
	});
});
