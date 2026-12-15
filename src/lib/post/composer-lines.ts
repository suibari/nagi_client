import { annotateMarkdownSource, type Block } from '$lib/atproto/markdown';

export type ComposerLine = {
	kind?: Block['type'];
	/** 入力欄で隠す行頭マーカー（`- ` や `> `）の長さ。文字のまま見せる行は 0。 */
	hidden: number;
};

const BULLET_MARKER = /^[-*][ \t]+/;
const QUOTE_MARKER = /^>[ \t]?/;
const LIST_MARKER = /^(?:([-*])|(\d{1,9})([.)]))[ \t]+/;
// 本文を書く前の `- ` だけの行。投稿では箇条書きにならないが、入力中は先に「•」を見せる。
const PENDING_BULLET = /^[-*][ \t]+$/;

/**
 * 入力欄の各行の種別と、隠すマーカーの長さ。装飾・カーソル・キー操作は、行の文字を個別に
 * 判定せず必ずこれを使う（post-composer の設計 D13）。
 */
export function composerLines(source: string): ComposerLine[] {
	const { lines } = annotateMarkdownSource(source);
	return source.split('\n').map((text, index) => {
		const parsed = lines[index];
		const kind = (!parsed || parsed === 'p') && PENDING_BULLET.test(text) ? 'ul' : parsed;
		const marker =
			kind === 'ul'
				? BULLET_MARKER.exec(text)
				: kind === 'quote'
					? QUOTE_MARKER.exec(text)
					: undefined;
		return { kind, hidden: marker?.[0].length ?? 0 };
	});
}

/** 箇条書きの行なら、マーカーの長さと次の項目のマーカー。コードや水平線の行では undefined。 */
export function listItem(text: string, kind: ComposerLine['kind']) {
	if (kind === 'code' || kind === 'rule') return undefined;
	const marker = LIST_MARKER.exec(text);
	if (!marker) return undefined;
	return {
		length: marker[0].length,
		next: marker[1] ? `${marker[1]} ` : `${Number(marker[2]) + 1}${marker[3]} `,
	};
}
