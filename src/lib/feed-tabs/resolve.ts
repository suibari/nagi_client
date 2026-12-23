import {
	ApiRequestError,
	getHomeTimeline,
	getHomeTimelineSince,
	getRecommended,
	getTimeline,
	getTimelineSince,
	searchPosts,
	searchPostsByQuery,
	searchPostsSince,
} from '$lib/api/appview';
import type { FeedItem, TimelinePage } from '$lib/api/types';
import { feedRead, feedReadPoint } from '$lib/feed/unread.svelte';
import { FeedGuidanceError } from '$lib/feed/load-failure';
import type { FeedReadPoint } from '$lib/feed/read-point.svelte';
import type { SinceFetcher } from '$lib/feed/feed.svelte';
import { m } from '$lib/i18n/i18n.svelte';
import type { ReadWatermark } from '$lib/unread/watermark.svelte';
import type { BskyFeedRef } from '$lib/bsky/agent';
import type { FeedTab } from './types';

/**
 * タブ1枚を「どう取ってどう出すか」に落としたもの。取得経路は既存の XRPC を
 * そのまま指すだけで、新しい経路は作らない — こっそり投稿の扱いを含む可視性は
 * すべてサーバー側の既存クエリが決めており、タブ化で変わってはいけない。
 */
export type FeedTabSpec = {
	/** Feed インスタンスのキャッシュキー。同じキーなら同じ取得結果とみなす。 */
	key: string;
	fetcher: (cursor?: string) => Promise<TimelinePage>;
	optimisticFilter: (item: FeedItem) => boolean;
	/** 取得で進める単一の既読位置（おすすめ）。 */
	watermark?: ReadWatermark;
	/** 表示で進める最新の既読の1点（FEED-13：ホーム・グローバル・タグ）。 */
	readPoint?: FeedReadPoint;
	/** 1点の位置から境目の前後を取る（FEED-14・API-30）。readPoint を持つタブだけ。 */
	fetchSince?: SinceFetcher;
	empty: () => string;
	/** 未ログイン向けの案内を出すタブ（従来の `/feed`）。 */
	showGuestHero?: boolean;
	/** 401/403 のときに再ログイン導線を出すタブ（ホームだけ）。 */
	handleHomeAuthError?: boolean;
	/** 見たい人の選び方を案内するタブ（サインイン中のホームだけ。FEED-26）。 */
	showHomeListGuide?: boolean;
	/** ハッシュタグタブのとき、タグの投稿一覧（/search）へ渡すタグ。 */
	tag?: string;
	/**
	 * Bluesky のフィードタブ。中身は BskyFeedShell が PDS 経由で読むので、
	 * 呼び出し側はこれがあれば FeedShell ではなくそちらを描画する。
	 */
	bsky?: { feed: BskyFeedRef };
};

/** タブバー・設定画面・プレビューで共通の表示名。 */
export function feedTabLabel(tab: FeedTab): string {
	switch (tab.kind) {
		case 'list':
			return m.navHome();
		case 'global':
			return m.navGlobal();
		case 'custom':
			return m.navRecommended();
		case 'hashtag':
			return tab.query ? `#${tab.query}` : m.feedTabsKindHashtag();
		case 'search':
			return tab.query ?? m.feedTabsKindSearch();
		case 'bsky':
			return (
				tab.label ?? (tab.source === 'following' ? m.feedTabsBskyFollowing() : m.feedTabsKindBsky())
			);
	}
}

/**
 * ホームは本人向けなので、認可が足りないときだけ文言を差し替える。
 * MainFeed が持っていた分岐をここへ移した（タブ化で呼び出し元が増えたため）。
 */
function homeFetcher(onAuthError: (failed: boolean) => void) {
	return async (cursor?: string) => {
		onAuthError(false);
		try {
			return await getHomeTimeline(cursor);
		} catch (error) {
			if (error instanceof ApiRequestError && (error.status === 401 || error.status === 403)) {
				onAuthError(true);
				throw new FeedGuidanceError(m.homeFeedAuthRequired());
			}
			throw error;
		}
	};
}

/**
 * タブ記述子を実行仕様へ。did はキャッシュキーと「ホームを本人向けに引くか」の判定に使う。
 * onAuthError は FeedShell の state を更新するためのコールバック。
 */
export function resolveFeedTab(
	tab: FeedTab,
	ctx: { did?: string; onAuthError?: (failed: boolean) => void },
): FeedTabSpec {
	const scope = ctx.did ?? 'guest';
	const noop = () => undefined;
	switch (tab.kind) {
		case 'list': {
			// 未ログインではホームリストが無いので、従来どおりグローバルを見せる。
			if (!ctx.did)
				return {
					key: `${scope}:global`,
					fetcher: getTimeline,
					optimisticFilter: (item) => !(item.threadKossori ?? item.kossori),
					readPoint: feedReadPoint('global'),
					fetchSince: getTimelineSince,
					empty: m.feedEmpty,
					showGuestHero: true,
				};
			return {
				key: `${scope}:home`,
				fetcher: homeFetcher(ctx.onAuthError ?? noop),
				optimisticFilter: (item) => !item.reply && !(item.threadKossori ?? item.kossori),
				readPoint: feedReadPoint('home', ctx.did),
				fetchSince: getHomeTimelineSince,
				empty: m.homeFeedEmpty,
				handleHomeAuthError: true,
				showHomeListGuide: true,
			};
		}
		case 'global':
			return {
				key: `${scope}:global`,
				fetcher: getTimeline,
				optimisticFilter: (item) => !(item.threadKossori ?? item.kossori),
				readPoint: feedReadPoint('global', ctx.did),
				fetchSince: getTimelineSince,
				empty: m.feedEmpty,
				showGuestHero: true,
			};
		case 'custom':
			// 今はおすすめだけ（FEED-10）。ユーザー定義のカスタムフィードもここに入る予定。
			return {
				key: `${scope}:recommended`,
				fetcher: getRecommended,
				// 候補かどうかはサーバーが反応と興味で決める。直後の自分の投稿はどちらも満たさない。
				optimisticFilter: () => false,
				watermark: feedRead('recommended', ctx.did),
				empty: m.recommendedEmpty,
				// 未サインインの最初のタブなので、グローバルと同じ案内を出す。
				showGuestHero: true,
			};
		case 'hashtag': {
			const tag = tab.query ?? '';
			return {
				key: `${scope}:hashtag:${tag}`,
				fetcher: (cursor) => searchPosts(tag, cursor),
				// 楽観投稿は本文のタグを解釈しないと一致を判定できないので出さない。
				optimisticFilter: () => false,
				// タグの投稿は時系列で並ぶので、未読を持てる。
				readPoint: feedReadPoint(`hashtag.${encodeURIComponent(tag)}`, ctx.did),
				fetchSince: (since, trailing) => searchPostsSince(tag, since, trailing),
				empty: m.searchTagEmpty,
				tag,
			};
		}
		case 'search': {
			const query = tab.query ?? '';
			return {
				key: `${scope}:search:q:${query}`,
				// 意味検索(semantic)は Ollama への往復が走る。タブは開くたびに叩かれるので
				// 一致(exact)に固定する。あいまい検索が要るときは /search へ。
				fetcher: (cursor) => searchPostsByQuery(query, cursor, 'exact'),
				// 検索結果に楽観投稿を混ぜても一致するとは限らないので出さない。
				optimisticFilter: () => false,
				// 結果の並びが安定しないため未読の意味がない（/search も渡していない）。
				empty: m.searchExactEmpty,
			};
		}
		case 'bsky': {
			const feed: BskyFeedRef =
				tab.source === 'following'
					? { kind: 'timeline' }
					: { kind: 'generator', uri: tab.uri ?? '' };
			return {
				key: `${scope}:bsky:${feed.kind === 'timeline' ? 'following' : feed.uri}`,
				// 取得は BskyFeedShell が持つ。Nagi の Feed がここを叩くことはない。
				fetcher: async () => ({ items: [], hasMore: false }),
				optimisticFilter: () => false,
				empty: m.bskyFeedEmpty,
				bsky: { feed },
			};
		}
	}
}
