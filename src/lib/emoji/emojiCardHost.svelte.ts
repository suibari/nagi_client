import type { EmojiGuideItem } from '$lib/api/types';
import type { EmojiExplanation } from './explanations';

export type EmojiCardHostState = {
	item: EmojiGuideItem;
	/** 詳細の取得に失敗したときに代わりに出す短い版（ホバーで出していた分）。 */
	fallback?: EmojiExplanation | null;
};

/**
 * 本文・リアクションの絵文字から開く、えもじずかんの詳細（EMOJI-16）。画面に1つだけ出す。
 * 描画は EmojiCardDialogHost が行う。
 */
class EmojiCardHost {
	current = $state<EmojiCardHostState>();

	open(state: EmojiCardHostState) {
		this.current = state;
	}

	close() {
		this.current = undefined;
	}
}

export const emojiCardHost = new EmojiCardHost();
