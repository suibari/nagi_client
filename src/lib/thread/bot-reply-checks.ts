import { browser } from '$app/environment';
import { session } from '$lib/oauth/session.svelte';
import { writable } from 'svelte/store';
import { getThread } from '$lib/api/appview';
import { BotReplyChecks } from './bot-reply-collapse';

export const botReplyChecks = new BotReplyChecks(getThread);
/** ルートごとの無効化の回数。表示中のカードは、自分のルートの値が変わったときだけ確かめ直す。 */
export const botReplyCheckRevisions = writable<ReadonlyMap<string, number>>(new Map());

/** 投稿・削除のあったスレッドだけを確かめ直す。全部を捨てると、表示中の件数だけ取得が走る。 */
export function invalidateBotReplyChecks(rootUri: string) {
	botReplyChecks.invalidate(rootUri);
	botReplyCheckRevisions.update((revisions) =>
		new Map(revisions).set(rootUri, (revisions.get(rootUri) ?? 0) + 1),
	);
}

if (browser) {
	let viewer: string | undefined;
	session.subscribe((value) => {
		if (viewer === value?.did) return;
		viewer = value?.did;
		botReplyChecks.clear();
	});
}
