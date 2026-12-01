import type { DraftContent } from '$lib/api/types';

/** 下書きの画像のうち、保存済みかの判定に使う部分（POST-13）。blob 自体は比べない。 */
export type DraftImageKey = { alt: string; contentWarning?: boolean };

export function draftContentKey(
	content: Omit<DraftContent, 'images'> & { images?: DraftImageKey[] },
): string {
	return JSON.stringify({
		text: content.text,
		mentions: content.mentions.map(({ start, end, did, handle }) => ({ start, end, did, handle })),
		emojis: content.emojis.map(({ start, end, uri }) => ({ start, end, uri })),
		linkCards: content.linkCards.map(({ uri, title, description }) => ({
			uri,
			title,
			description,
		})),
		dismissedUrls: content.dismissedUrls,
		quoteUri: content.quoteUri,
		articleTitle: content.articleTitle ?? '',
		articleTags: content.articleTags ?? [],
		images: (content.images ?? []).map(({ alt, contentWarning }) => [alt, Boolean(contentWarning)]),
	});
}
