import { postFollowNotice } from '$lib/feed/post-follow.svelte';
import { m } from '$lib/i18n/i18n.svelte';

/** ポストのメニューのURLのコピー（FEED-16・BSKY-17）。結果は画面下の通知で伝える。 */
export async function copyPostUrl(url: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(url);
		postFollowNotice.flash(m.postUrlCopied());
	} catch {
		postFollowNotice.flash(m.postUrlCopyFailed());
	}
}
