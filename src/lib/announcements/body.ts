import { parsePostText } from '$lib/atproto/facets';
import { parseRichText, type Block, type InlineRun } from '$lib/atproto/markdown';
import { SITE_ORIGIN } from '$lib/seo/seo';

/** お知らせの本文で使える書き方（UI-23）だけの、描画用のブロック。ほかの書き方は AppView が配信しない。 */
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
