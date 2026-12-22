import type { PostAssistView } from '$lib/api/appview';
import type { EmojiView } from '$lib/api/types';
import type { Locale } from '$lib/i18n/i18n.svelte';
import { mutes } from '$lib/mute/mutes.svelte';
import { hiddenReactionEmoji } from './hiddenEmoji';
import { suggestionMeaningText } from './suggestionMeaning';

/** おたすけの吹き出しに出す絵文字の候補（POST-16）。 */
export type AssistEmoji = {
	emoji: EmojiView;
	explanation?: { ja: string; en: string };
};

/**
 * 応答から、吹き出しに出す候補を1件だけ選ぶ。書き進めているとき（affirm）に限り、
 * ミュートした絵文字・ミュートした相手の絵文字・全体非表示の絵文字は除く
 * （AppView も除くが、応答の後にミュートしたときのために端末の控えでも確かめる）。
 */
export function pickAssistEmoji(
	result: Pick<PostAssistView, 'emojis'>,
	mode: 'affirm' | 'question',
): AssistEmoji | undefined {
	if (mode !== 'affirm') return undefined;
	return (result.emojis ?? []).find(
		(item) =>
			item?.emoji?.uri &&
			item.emoji.name &&
			!hiddenReactionEmoji(item.emoji) &&
			!mutes.hasActor(item.emoji.did),
	);
}

/** 表示言語の意味。無ければ null（他方の言語では代えない、EMOJI-14 と同じ）。 */
export const assistEmojiMeaning = (choice: AssistEmoji, locale: Locale): string | null =>
	suggestionMeaningText(choice.explanation ?? null, locale);
