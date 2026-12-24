import type { EmojiView } from '$lib/api/types';

export type ComposerSuggestionToken =
	| { kind: 'mention'; start: number; end: number; query: string }
	| { kind: 'tag'; start: number; end: number; query: string; marker: '#' | '＃' }
	| { kind: 'emoji'; start: number; end: number; query: string };

// EMOJI-22。\p{Script=Latin} と \p{Nd} は全角英数字も含む（１２:３０ を防ぐ）。
const EMOJI_BOUNDARY = String.raw`(?:^|[^\p{Script=Latin}\p{Nd}/:])`;
const EMOJI_NAME = String.raw`[\p{L}\p{N}_-]+`;
const EMOJI_QUERY = new RegExp(
	String.raw`(?:(?<=${EMOJI_BOUNDARY})|(?<=${EMOJI_BOUNDARY}(?::${EMOJI_NAME}:)+)):(${EMOJI_NAME})$`,
	'u',
);

export function detectComposerSuggestionToken(
	value: string,
	caret: number,
	options: { mentions: boolean },
): ComposerSuggestionToken | undefined {
	const before = value.slice(0, caret);
	const mention = options.mentions ? /(^|[\s(\[{])@([^\s@]*)$/.exec(before) : undefined;
	if (mention?.[2])
		return {
			kind: 'mention',
			start: caret - mention[2].length - 1,
			end: caret,
			query: mention[2],
		};
	// facets.ts と同じく、行頭か空白の直後の # / ＃ だけをハッシュタグとして扱う。
	const tag = /(^|\s)([#＃])([^\s#＃]+)$/u.exec(before);
	if (tag)
		return {
			kind: 'tag',
			start: caret - tag[3].length - 1,
			end: caret,
			query: tag[3],
			marker: tag[2] as '#' | '＃',
		};
	const emoji = EMOJI_QUERY.exec(before);
	if (emoji?.[1])
		return {
			kind: 'emoji',
			start: caret - emoji[1].length - 1,
			end: caret,
			query: emoji[1],
		};
}

/** カスタム絵文字は :name: に、Unicode 絵文字はその文字に置き換える。 */
export function replaceEmojiSuggestion(
	value: string,
	token: Extract<ComposerSuggestionToken, { kind: 'emoji' }>,
	emoji: EmojiView | string,
) {
	const inserted = typeof emoji === 'string' ? emoji.normalize('NFC') : emoji.name;
	const text = `${value.slice(0, token.start)}${inserted}${value.slice(token.end)}`;
	return {
		text,
		start: token.start,
		end: token.start + inserted.length,
		delta: inserted.length - (token.end - token.start),
	};
}
