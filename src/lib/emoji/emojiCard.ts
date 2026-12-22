import type { EmojiAuthorView, EmojiCardView, EmojiGuideItem, EmojiView } from '$lib/api/types';
import { rememberExplanations } from './explanations';

/** 詳細に出す似た絵文字の上限（EMOJI-16）。 */
export const SIMILAR_SIZE = 5;

/** 作者行の出し方（EMOJI-16）。undefined は作者行を出さない。 */
export type AuthorLine =
	| { kind: 'inactive' }
	| { kind: 'actor'; actor: { did: string; handle: string; displayName?: string; avatar?: string } }
	| undefined;

export type EmojiCardDetail = {
	author: AuthorLine;
	explanation?: EmojiCardView['explanation'];
	similar: EmojiGuideItem[];
};

const text = (value: unknown): string | undefined =>
	typeof value === 'string' && value.trim() ? value : undefined;

/**
 * 作者行を決める（EMOJI-16）。ミュートした相手 → 出さない、停止・凍結 → 「停止中のアカウント」だけ、
 * handle が無い（削除済み・未解決）→ 出さない。知らない accountStatus も停止中として扱い、名前や顔を出さない。
 */
export function authorLine(
	author: Partial<EmojiAuthorView> | undefined,
	mutedActor: (did: string) => boolean,
): AuthorLine {
	const did = text(author?.did);
	if (!author || !did || mutedActor(did)) return undefined;
	if (author.accountStatus) return { kind: 'inactive' };
	const handle = text(author.handle);
	if (!handle || handle === did || handle === 'handle.invalid') return undefined;
	const displayName = text(author.displayName);
	const avatar = text(author.avatar);
	return {
		kind: 'actor',
		actor: { did, handle, ...(displayName ? { displayName } : {}), ...(avatar ? { avatar } : {}) },
	};
}

/**
 * 似た絵文字のうち出すもの（EMOJI-17）。並べ替えず、自身と出さない絵文字（ミュート・全体非表示）を除き、
 * 回数や順位など知らない項目は持ち込まない。
 */
export function visibleSimilar(
	similar: readonly unknown[] | undefined,
	self: string,
	hidden: (emoji: EmojiView) => boolean,
): EmojiGuideItem[] {
	const seen = new Set([self]);
	const items: EmojiGuideItem[] = [];
	for (const raw of Array.isArray(similar) ? similar : []) {
		if (items.length >= SIMILAR_SIZE) break;
		const item = raw as Partial<EmojiGuideItem> | null;
		const emoji = item?.emoji;
		if (!emoji?.uri || !emoji.did || seen.has(emoji.uri) || hidden(emoji)) continue;
		seen.add(emoji.uri);
		items.push({ emoji, explanation: item?.explanation });
	}
	return items;
}

/** 応答から詳細に使う分だけを取り出す。 */
export function cardDetail(
	view: Partial<EmojiCardView> | undefined,
	self: string,
	{
		mutedActor,
		hidden,
	}: { mutedActor: (did: string) => boolean; hidden: (emoji: EmojiView) => boolean },
): EmojiCardDetail {
	return {
		author: authorLine(view?.author, mutedActor),
		explanation: view?.explanation,
		similar: visibleSimilar(view?.similar, self, hidden),
	};
}

/** 詳細の応答で届いた解説（開いた絵文字と似た絵文字）を、ホバーの版にも反映する。 */
export function rememberCardExplanations(uri: string, view: Partial<EmojiCardView> | undefined) {
	if (!view) return;
	rememberExplanations([
		{ emoji: { uri }, explanation: view?.explanation },
		...(Array.isArray(view?.similar) ? view.similar : []),
	]);
}
