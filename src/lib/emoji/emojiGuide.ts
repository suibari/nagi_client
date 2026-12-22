import { ApiRequestError, getEmojiGuide } from '$lib/api/appview';
import type { EmojiGuideItem, EmojiGuideView, EmojiView } from '$lib/api/types';
import { rememberExplanations } from './explanations';

/** 各セクションに最初に並べる数。よく使われている絵文字は「もっと見る」でもこの数ずつ足す（EMOJI-11）。 */
export const SECTION_SIZE = 8;
/** 新着はミュート・全体非表示を除いても足りるよう、API-33 の上限まで引く。 */
export const RECENT_REQUEST = 12;
export const POPULAR_REQUEST = 100;
/** AppView の上限が60のままのときに引き直す数。 */
export const POPULAR_FALLBACK = 60;

type GuideFetcher = (
	recentLimit: number,
	popularLimit: number,
) => Promise<Partial<EmojiGuideView> | undefined>;

/**
 * ずかんの一覧を引く。AppView が上限の引き上げ前だと100件は400で断られるので、60件で引き直す。
 * 回数制限（429）は件数を減らしても通らず、枠をさらに使うだけなので引き直さない。
 */
export async function loadGuide(
	fetchGuide: GuideFetcher = getEmojiGuide,
): Promise<Partial<EmojiGuideView>> {
	let view: Partial<EmojiGuideView>;
	try {
		view = (await fetchGuide(RECENT_REQUEST, POPULAR_REQUEST)) ?? {};
	} catch (cause) {
		if (cause instanceof ApiRequestError && cause.status === 429) throw cause;
		view = (await fetchGuide(RECENT_REQUEST, POPULAR_FALLBACK)) ?? {};
	}
	rememberExplanations([...listOf(view.recent), ...listOf(view.popular)]);
	return view;
}

const listOf = (items: unknown): EmojiGuideItem[] => (Array.isArray(items) ? items : []);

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

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
	const copy = [...items];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/**
 * 応答から出さない絵文字（ミュート・全体非表示）を除く。新着は所定の数にし、よく使われている
 * 絵文字は、新着に出したものを除いた手元の全部を渡された順で返す。
 */
export function guideSections(
	view: Partial<EmojiGuideView> | undefined,
	hidden: (emoji: EmojiView) => boolean,
): GuideSections {
	const seen = new Set<string>();
	const recent = pick(view?.recent, hidden, seen, SECTION_SIZE);
	const popular = pick(view?.popular, hidden, seen, POPULAR_REQUEST);
	return { recent, popular };
}

/** 「シャッフル」の次の並び。いま見えている絵文字を後ろへ回し、先頭に別の絵文字が来るようにする。 */
export function reshuffled(
	items: readonly EmojiGuideItem[],
	visible: readonly EmojiGuideItem[],
	random: () => number = Math.random,
): EmojiGuideItem[] {
	const shown = new Set(visible.map((item) => item.emoji.uri));
	return [
		...shuffled(
			items.filter((item) => !shown.has(item.emoji.uri)),
			random,
		),
		...shuffled(
			items.filter((item) => shown.has(item.emoji.uri)),
			random,
		),
	];
}
