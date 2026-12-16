import { parsePostText } from '$lib/atproto/facets';
import { parseRichText, type Block, type InlineRun } from '$lib/atproto/markdown';
import { SITE_ORIGIN } from '$lib/seo/seo';

/** お知らせの本文で使える書き方（UI-23）だけの、描画用のブロック。 */
export type AnnouncementBlock = { gap?: number } & (
	| { type: 'p'; runs: InlineRun[] }
	| { type: 'ul'; items: InlineRun[][] }
	| { type: 'ol'; items: InlineRun[][]; start: number }
	| { type: 'rule' }
);

const runsOf = (block: Block): InlineRun[][] =>
	'runs' in block ? [block.runs] : 'items' in block ? block.items : [];

function parse(source: string): Block[] {
	// 投稿の解析は絶対URLだけをリンクにするので、Nagi内のパスはいったん公開URLに直す。
	const absolute = source.replace(/\]\((\/(?!\/)[^\s)]*)\)/g, `](${SITE_ORIGIN}$1)`);
	const { text, facets } = parsePostText(absolute);
	const blocks = parseRichText(text, facets);
	// プレビューや開発環境でも、別サイトではなく同じ画面の中で移動させる。
	for (const run of blocks.flatMap(runsOf).flat())
		if (run.href?.startsWith(`${SITE_ORIGIN}/`)) {
			run.href = run.href.slice(SITE_ORIGIN.length);
			run.external = false;
		}
	return blocks;
}

export const announcementBlocks = (source: string): AnnouncementBlock[] =>
	parse(source).filter(
		(block): block is AnnouncementBlock =>
			block.type === 'p' || block.type === 'ul' || block.type === 'ol' || block.type === 'rule',
	);

/** 記号を外した本文。Push と文字数に使う。 */
export function plainAnnouncementBody(source: string): string {
	const flat = (runs: InlineRun[]) => runs.map(({ text }) => text).join('');
	let plain = '';
	for (const block of announcementBlocks(source)) {
		const text =
			block.type === 'p'
				? flat(block.runs)
				: block.type === 'ul'
					? block.items.map((item) => `・${flat(item)}`).join('\n')
					: block.type === 'ol'
						? block.items.map((item, index) => `${block.start + index}. ${flat(item)}`).join('\n')
						: '';
		if (plain) plain += '\n'.repeat((block.gap ?? 0) + 1);
		plain += text;
	}
	// 罫線と、続けて空けた行は、1行の空きにまとめる。
	return plain.replace(/\n{3,}/g, '\n\n').trim();
}

/** 解釈されずに残った記号。書き間違いか、使えない書き方。 */
const LEFTOVER: [RegExp, string][] = [
	[/\*\*|~~|`/, '閉じていない記号'],
	[/\[[^\]\n]*\]\(/, 'リンクにならない書き方'],
	[/^\s+(?:[-*]|\d+[.)])\s/m, '入れ子の箇条書き'],
	[/^\s*\|.*\|/m, '表'],
	[/:[a-z][\w-]*:/i, 'カスタム絵文字'],
	[/<\/?[a-z][^>]*>/i, 'HTML'],
];

/** 使えない書き方の一覧。空ならそのまま同梱できる。 */
export function announcementBodyProblems(source: string): string[] {
	const problems = new Set<string>();
	// 文中の画像は「!」とリンクに読まれ、解析の結果からは見分けられない。
	if (/!\[[^\]\n]*\]\(/.test(source)) problems.add('画像やカード');
	const blocks = parse(source);
	for (const block of blocks) {
		if (block.type === 'quote') problems.add('引用');
		else if (block.type === 'code') problems.add('コード');
		else if (block.type === 'image' || block.type === 'card') problems.add('画像やカード');
		else if (block.type === 'h1' || block.type === 'h2' || block.type === 'h3')
			problems.add('見出し');
		for (const runs of runsOf(block)) {
			const text = runs.map((run) => run.text).join('');
			for (const [pattern, name] of LEFTOVER) if (pattern.test(text)) problems.add(name);
			for (const run of runs) {
				if (run.marks.some((mark) => mark !== 'bold')) problems.add('太字以外の装飾');
				if (run.tag) problems.add('ハッシュタグ');
				if (run.href && !/^(?:https:\/\/|\/)/.test(run.href)) problems.add('https 以外のリンク');
			}
		}
	}
	return [...problems];
}
