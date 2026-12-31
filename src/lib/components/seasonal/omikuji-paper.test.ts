import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import type { OmikujiPaperView } from '$lib/api/types';
import { clearLocalePreference, setLocalePreference } from '$lib/i18n/i18n.svelte';
import OmikujiPaper from './OmikujiPaper.svelte';

const paper: OmikujiPaperView = {
	year: 2027,
	title: '合成大吉',
	items: [
		{ key: 'wish', labelJa: '願望', labelEn: 'Wishes' },
		{ key: 'love', labelJa: '恋愛', labelEn: 'Love' },
		{ key: 'study', labelJa: '学問', labelEn: 'Study' },
	],
	commentStatus: 'writing',
};
const body = (value: OmikujiPaperView) => render(OmikujiPaper, { props: { paper: value } }).body;
const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;

afterEach(() => clearLocalePreference());

describe('OmikujiPaper（SEASON-10）', () => {
	it.each([
		['ja', '願望', 'botたんが解説を書いています…'],
		['en', 'Wishes', 'Bot-tan is writing the explanation…'],
	] as const)(
		'解説待ちは題と項目名を出し、待っていることを1回だけ伝える（%s）',
		(locale, label, text) => {
			setLocalePreference(locale);
			const html = body(paper);
			expect(html).toContain('合成大吉');
			expect(html).toContain(label);
			expect(html).toContain(text);
			expect(count(html, /role="status"/g)).toBe(1);
			expect(html).toContain('aria-busy="true"');
			// 項目ごとの欄と締めに仮の行を敷き、「…」だけの欄は作らない。
			expect(count(html, /class="placeholder[^>]*aria-hidden="true"/g)).toBe(4);
			expect(html).not.toMatch(/>\s*…\s*</);
		},
	);

	it('書き上がった紙と書けなかった紙には、待っている表示を出さない', () => {
		setLocalePreference('ja');
		const ready = body({
			...paper,
			items: paper.items.map((item) => ({ ...item, commentJa: '合成の一言' })),
			commentJa: '合成の締め',
			commentStatus: 'ready',
		});
		expect(count(ready, /合成の一言/g)).toBe(3);
		for (const html of [ready, body({ ...paper, commentStatus: 'failed' })]) {
			expect(html).not.toContain('placeholder');
			expect(html).not.toContain('role="status"');
			expect(html).not.toContain('aria-busy="true"');
		}
	});
});
