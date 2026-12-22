/**
 * えもじずかんのコメントの文字数（EMOJI-20）。
 *
 * bot-tan-core の packages/nagi-lexicon/src/emojiCommentText.ts（8236872e）の写し。
 * npm パッケージにせず両方に同じ関数を置き、共通ケース（commentTextCases.ts）を両方で通して
 * 一致を確かめる（2026-12-22 オーナー決定）。数え方を変えるときは両リポジトリを同じ変更で直す。
 * ずれると「書けたのに AppView が表示しない」コメントが生まれる。
 */

/** 書記素の上限。言語を問わず一律（決定5）。Lexicon の maxGraphemes と同じ。 */
export const EMOJI_COMMENT_MAX_GRAPHEMES = 150;
/** UTF-8 のバイト数の上限。Lexicon の maxLength と同じで、レコードに書く本文そのものに掛かる。 */
export const EMOJI_COMMENT_MAX_BYTES = 1500;

export type EmojiCommentTextStatus = {
	/** 数えた書記素の数（正規化した後）。 */
	graphemes: number;
	/** 表示できる長さか。false のときは reason に理由が入る。 */
	ok: boolean;
	/** empty: 空・空白だけ。tooLong: 150書記素を超える。tooManyBytes: 本文が1500バイトを超える。 */
	reason?: 'empty' | 'tooLong' | 'tooManyBytes';
};

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** 数える前の正規化。NFC にして前後の空白を落とす。 */
export function normalizeEmojiCommentText(text: string): string {
	return text.normalize('NFC').trim();
}

/** 正規化した後の書記素の数。 */
export function countEmojiCommentGraphemes(text: string): number {
	let count = 0;
	for (const _ of segmenter.segment(normalizeEmojiCommentText(text))) count += 1;
	return count;
}

/**
 * コメントとして出せる長さか。バイト数は正規化する前の本文（レコードに書く値）で数える。
 * クライアントは書く前にこれで止め、AppView は取り込んだ本文をこれで見て表示を決める。
 */
export function emojiCommentTextStatus(text: string): EmojiCommentTextStatus {
	const graphemes = countEmojiCommentGraphemes(text);
	if (graphemes === 0) return { graphemes, ok: false, reason: 'empty' };
	if (graphemes > EMOJI_COMMENT_MAX_GRAPHEMES) return { graphemes, ok: false, reason: 'tooLong' };
	if (new TextEncoder().encode(text).length > EMOJI_COMMENT_MAX_BYTES)
		return { graphemes, ok: false, reason: 'tooManyBytes' };
	return { graphemes, ok: true };
}
