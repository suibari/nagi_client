import { getEmojiExplanations, searchEmojis } from '$lib/api/appview';
import type { EmojiGuideItem } from '$lib/api/types';
import { rememberExplanations } from './explanations';

/** ずかんの検索結果に並べる上限（EMOJI-13）。 */
export const SEARCH_SIZE = 20;
/** ミュートを除いても足りるよう多めに引く。解説の照会1回分（50件）に収める。 */
export const SEARCH_REQUEST = 30;
/** searchEmojis の q の上限。 */
export const SEARCH_QUERY_MAX = 64;
/** 打鍵ごとに問い合わせないための待ち。ピッカーの検索と同じ。 */
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * 名前と意味でカスタム絵文字を探し、解説を結び付けて返す。並びは AppView の順のまま。
 * ピッカーの searchEmojiSuggestions と違い、本人のPDSの絵文字は補わず、失敗は投げる
 * （ずかんは手元の候補で代えられないので、見つからないことと区別して示す）。
 * 解説だけが引けないときは、解説の無い絵文字として返す。
 */
export async function searchGuideEmojis(
	query: string,
	signal?: AbortSignal,
): Promise<EmojiGuideItem[]> {
	const q = query.trim();
	if (!q) return [];
	const { emojis = [] } = await searchEmojis({ q, semantic: true, limit: SEARCH_REQUEST, signal });
	signal?.throwIfAborted();
	if (!emojis.length) return [];
	const explanations = await getEmojiExplanations(
		emojis.map((emoji) => emoji.uri),
		signal,
	).then(
		(response) => response.explanations,
		() => undefined,
	);
	signal?.throwIfAborted();
	const byUri = new Map(explanations?.map(({ uri, short, long }) => [uri, { short, long }]));
	const items = emojis.map((emoji) => ({ emoji, explanation: byUri.get(emoji.uri) }));
	// 解説だけが引けなかったときは、手元のホバーの版を消さない。
	if (explanations) rememberExplanations(items);
	return items;
}
