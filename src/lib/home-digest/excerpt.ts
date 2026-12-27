import type { PostView } from '$lib/api/types';
import { parseContentWarning } from '$lib/atproto/contentWarning';
import { contentModerationDisplay } from '$lib/moderation/preferences.svelte';

/**
 * まとめに出す本文の抜き出し（FEED-33）。伏せた部分・警告の付いた投稿の本文は出さない。
 * 伏せる必要があるときは `masked: true` で、本文は伏せる手前まで（無ければ空）。
 */
export function digestExcerpt(post: PostView): { text: string; masked: boolean } {
	if (post.cwRestricted) return { text: '', masked: true };
	const moderation = contentModerationDisplay(post);
	if (moderation.hidden || moderation.warn) return { text: '', masked: true };
	const parsed = parseContentWarning(post.text);
	if (parsed.status === 'valid')
		return { text: flatten(post.text.slice(0, parsed.markerStart)), masked: true };
	return { text: flatten(post.text), masked: false };
}

const flatten = (text: string) => text.replace(/\s+/g, ' ').trim();
