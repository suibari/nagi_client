import type { EmojiGuideItem, EmojiGuideView, EmojiView } from '$lib/api/types';

/** えもじずかんの上に並べる、最近登録された絵文字の数（EMOJI-11）。 */
export const RECENT_SIZE = 6;
/** えもじずかんの下に並べる、よく使われている絵文字の数（EMOJI-11）。 */
export const POPULAR_SIZE = 30;
/** ミュート・全体非表示を除いても足りるよう、多めに引く（API-33 の上限は新着12・よく使われる60）。 */
export const RECENT_REQUEST = 9;
export const POPULAR_REQUEST = 40;

export type GuideSections = { recent: EmojiGuideItem[]; popular: EmojiGuideItem[] };

function pick(
	items: readonly EmojiGuideItem[] | undefined,
	hidden: (emoji: EmojiView) => boolean,
	seen: Set<string>,
	size: number,
): EmojiGuideItem[] {
	const visible: EmojiGuideItem[] = [];
	for (const item of Array.isArray(items) ? items : []) {
		if (visible.length >= size) break;
		if (!item?.emoji?.uri || seen.has(item.emoji.uri) || hidden(item.emoji)) continue;
		seen.add(item.emoji.uri);
		// 回数や順位など、知らない項目は持ち込まない。
		visible.push({ emoji: item.emoji, explanation: item.explanation });
	}
	return visible;
}

/** 順位に見えないよう、表示のたびに並びを混ぜる。 */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/**
 * 応答から出さない絵文字（ミュート・全体非表示）を除き、新着は新しい順のまま、よく使われている
 * 絵文字は混ぜてから所定の数にする。新着に出した絵文字はよく使われている側に重ねない。
 */
export function guideSections(
	view: Partial<EmojiGuideView> | undefined,
	hidden: (emoji: EmojiView) => boolean,
	random: () => number = Math.random,
): GuideSections {
	const seen = new Set<string>();
	const recent = pick(view?.recent, hidden, seen, RECENT_SIZE);
	const popular = pick(shuffled(view?.popular ?? [], random), hidden, seen, POPULAR_SIZE);
	return { recent, popular };
}
