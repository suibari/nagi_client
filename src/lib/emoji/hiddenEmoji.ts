import type { EmojiView, ReactionView } from '$lib/api/types';
import { mutes } from '$lib/mute/mutes.svelte';
import type { ReactionChoice } from './reactionUsage';

type HideableEmoji = Pick<EmojiView, 'uri'> & Pick<Partial<EmojiView>, 'operatorHidden'>;

/** 本人が通報して非表示にした絵文字か（MOD-06）。 */
export const mutedEmoji = (emoji: HideableEmoji | undefined): boolean =>
	Boolean(emoji && mutes.hidesEmoji(emoji.uri));

/** リアクション・通知の場所で、画像も名前も出さない絵文字か（MOD-06・MOD-07）。 */
export const hiddenReactionEmoji = (emoji: HideableEmoji | undefined): boolean =>
	Boolean(emoji && (emoji.operatorHidden || mutes.hidesEmoji(emoji.uri)));

/**
 * 投稿に付いたリアクションから、出さない絵文字の集まりを除く。全体非表示の絵文字でも、
 * 自分が付けたものは残す（MOD-07）。ミュートした絵文字は自分が付けたものも除く（MOD-06）。
 */
export function visibleReactions(
	reactions: ReactionView[],
	reactedByViewer: (reaction: ReactionView) => boolean,
): ReactionView[] {
	if (!mutes.hiddenEmojis.length && !reactions.some((r) => r.bluemoji?.operatorHidden))
		return reactions;
	return reactions.filter((reaction) => {
		const emoji = reaction.bluemoji;
		if (!emoji) return true;
		if (mutedEmoji(emoji)) return false;
		return !emoji.operatorHidden || reactedByViewer(reaction);
	});
}

/** お気に入り・最近から、ミュートした絵文字を除く。データは呼び出し側に残す（MOD-06）。 */
export function withoutMutedChoices<T extends ReactionChoice>(choices: T[]): T[] {
	if (!mutes.hiddenEmojis.length) return choices;
	return choices.filter((choice) => choice.kind !== 'custom' || !mutedEmoji(choice.emoji));
}

type ReactionNotification = {
	type: string;
	reaction?: { emoji: string; bluemoji?: EmojiView };
	reactions?: { emoji: string; bluemoji?: EmojiView }[];
};

/**
 * リアクションの通知から、出さない絵文字を除く。まとめた通知は残る絵文字だけにし、
 * 1つも残らなければ通知ごと除く（MOD-06・MOD-07）。
 */
export function visibleNotifications<T extends ReactionNotification>(items: T[]): T[] {
	return items.flatMap((item) => {
		if (item.type !== 'reaction' || !item.reaction) return [item];
		const all = item.reactions?.length ? item.reactions : [item.reaction];
		const shown = all.filter((reaction) => !hiddenReactionEmoji(reaction.bluemoji));
		if (shown.length === all.length) return [item];
		if (!shown.length) return [];
		return [{ ...item, reaction: shown[shown.length - 1], reactions: shown }];
	});
}
