import type { EmojiGuideItem, EmojiView } from '$lib/api/types';

/** えもじずかんに並べる数（EMOJI-11）。 */
export const GUIDE_SIZE = 30;
/** ミュート・全体非表示を除いても30個残るよう、多めに引く（API-33 の上限は60）。 */
export const GUIDE_REQUEST = 45;

/**
 * 応答から出さない絵文字を除き、30個にする。AppView が解説のある絵文字を先に並べるので、
 * 順は変えずに先頭から取る。同じ絵文字が重なったら1つにする。
 */
export function visibleGuideItems(
	items: readonly EmojiGuideItem[],
	hidden: (emoji: EmojiView) => boolean,
	size = GUIDE_SIZE,
): EmojiGuideItem[] {
	const seen = new Set<string>();
	const visible: EmojiGuideItem[] = [];
	for (const item of items) {
		if (!item?.emoji?.uri || seen.has(item.emoji.uri) || hidden(item.emoji)) continue;
		seen.add(item.emoji.uri);
		visible.push({ emoji: item.emoji, explanation: item.explanation });
		if (visible.length >= size) break;
	}
	return visible;
}
