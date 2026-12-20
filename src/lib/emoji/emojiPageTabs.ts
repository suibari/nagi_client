/** 絵文字ページのタブ（EMOJI-10）。並びは画面のタブの順。 */
export const EMOJI_PAGE_TABS = ['create', 'guide', 'mine'] as const;
export type EmojiPageTab = (typeof EMOJI_PAGE_TABS)[number];

/**
 * `?tab=` の値から開くタブを決める。`generate` は独立したタブではなく、
 * 「えもじをつくる」の中の「AIでつくる」を指す（通知のリンクと権限の更新の戻り先が使う）。
 * 廃止した値（single・batch など）や不正な値は既定のタブにする。
 */
export function resolveEmojiPageTab(value: string | null): {
	tab: EmojiPageTab;
	section?: 'generate';
} {
	if (value === 'generate') return { tab: 'create', section: 'generate' };
	const tab = EMOJI_PAGE_TABS.find((item) => item === value);
	return { tab: tab ?? 'create' };
}

/** タブを選んだときの `?tab=` の値。既定のタブは付けない。 */
export const emojiPageTabParam = (tab: EmojiPageTab): string | undefined =>
	tab === 'create' ? undefined : tab;
