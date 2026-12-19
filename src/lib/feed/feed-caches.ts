import { BskyFeed } from '$lib/bsky/feed.svelte';
import type { BskyFeedRef } from '$lib/bsky/agent';
import type { FeedTabSpec } from '$lib/feed-tabs/resolve';
import { mutes } from '$lib/mute/mutes.svelte';
import { privateList } from '$lib/private-list/private-list.svelte';
import { FeedCache } from './cache';
import { Feed } from './feed.svelte';

/**
 * タブごとのフィード状態。FeedShell / BskyFeedShell と、スワイプ中に隣のタブを
 * 覗かせる FeedPeek が同じものを見る。生成は読み込みを伴うので get 系は副作用あり。
 */
export const nagiFeeds = new FeedCache<Feed>();
export const bskyFeeds = new FeedCache<BskyFeed>();

// ミュートの除外は AppView が取得時に行うため、変更前に取ったフィードは作り直す。
let mutesVersion = mutes.version;
// ホームに出る人は AppView が取得時に決めるため、リストを変える前に取ったホームは使わない。
let homeListVersion = privateList.version;

export function nagiFeedFor(spec: FeedTabSpec) {
	if (mutes.version !== mutesVersion) {
		mutesVersion = mutes.version;
		nagiFeeds.clear();
	}
	if (privateList.version !== homeListVersion) {
		homeListVersion = privateList.version;
		for (const key of [...nagiFeeds.keys()]) if (key.endsWith(':home')) nagiFeeds.delete(key);
	}
	return nagiFeeds.get(spec.key, () => {
		const feed = new Feed(
			spec.fetcher,
			spec.optimisticFilter,
			spec.watermark,
			spec.readPoint,
			spec.fetchSince,
		);
		void feed.load();
		return feed;
	});
}

export function bskyFeedFor(key: string, ref: BskyFeedRef) {
	return bskyFeeds.get(key, () => {
		const feed = new BskyFeed(ref);
		void feed.load();
		return feed;
	});
}
