import type { EmojiView, ReactionView } from '$lib/api/types';
import { mutes } from '$lib/mute/mutes.svelte';
import { operatorHiddenEmojis } from './operatorHidden.svelte';
import type { ReactionChoice } from './reactionUsage';

type HideableEmoji = Pick<EmojiView, 'uri'> & Pick<Partial<EmojiView>, 'operatorHidden'>;

/** 本人が絵文字ミュートした絵文字か（EMOJI-07）。 */
export const mutedEmoji = (emoji: HideableEmoji | undefined): boolean =>
	Boolean(emoji && mutes.hidesEmoji(emoji.uri));

/** 運営が全体非表示にした絵文字か（作者単位を含む、MOD-07）。応答の印と、照会の結果のどちらかで判定する。 */
export const operatorHiddenEmoji = (emoji: HideableEmoji | undefined): boolean =>
	Boolean(emoji && (emoji.operatorHidden || operatorHiddenEmojis.has(emoji.uri)));

/** リアクション・通知・候補・お気に入りと最近で、画像も名前も出さない絵文字か（EMOJI-07・MOD-07）。 */
export const hiddenReactionEmoji = (emoji: HideableEmoji | undefined): boolean =>
	mutedEmoji(emoji) || operatorHiddenEmoji(emoji);

/** 投稿に付いたリアクションから、出さない絵文字の集まりを、付けた人に関わらず除く。 */
export function visibleReactions(reactions: ReactionView[]): ReactionView[] {
	return reactions.filter((reaction) => !hiddenReactionEmoji(reaction.bluemoji));
}

/** お気に入り・最近から出さない絵文字を除く。データは呼び出し側に残す。 */
export function withoutHiddenChoices<T extends ReactionChoice>(choices: T[]): T[] {
	return choices.filter((choice) => choice.kind !== 'custom' || !hiddenReactionEmoji(choice.emoji));
}

/**
 * お気に入り・最近のカスタム絵文字が全体非表示になっていないか照会する（API-21）。
 * 結果が届くまでは端末の控えで判定し、届いたら表示が追従する。
 */
export function refreshChoicesOperatorHidden(choices: readonly ReactionChoice[]) {
	void operatorHiddenEmojis.refresh(
		choices.flatMap((choice) => (choice.kind === 'custom' ? [choice.emoji.uri] : [])),
	);
}

/** 候補から出さない絵文字を除く（本人の絵文字を含む）。 */
export function withoutHiddenEmojis<T extends HideableEmoji>(emojis: T[]): T[] {
	return emojis.filter((emoji) => !hiddenReactionEmoji(emoji));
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
