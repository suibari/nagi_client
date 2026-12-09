import { EntryMotion } from './entry-motion.svelte';
import type { ActorView, FeedItem, Page, PostView } from '$lib/api/types';
import { m } from '$lib/i18n/i18n.svelte';
import {
	isNewerPosition,
	type ReadPosition,
	type ReadWatermark,
	type UnreadView,
} from '$lib/unread/watermark.svelte';
import type { FeedReadRanges, ReadRange, ReadRangesView } from './read-ranges.svelte';
import { optimisticPosts } from './optimistic-posts.svelte';
import { postFollow } from './post-follow.svelte';
import { postTranslations } from '$lib/i18n/postTranslations.svelte';
import type { FeedArrival } from '$lib/sound/arrivals';

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const positionOf = (item: FeedItem): ReadPosition | undefined =>
	Number.isNaN(Date.parse(item.indexedAt))
		? undefined
		: { indexedAt: item.indexedAt, uri: item.uri };
/** 「前回の続きへ」で探す最大ページ数（FEED-14）。 */
export const CONTINUE_MAX_PAGES = 10;
const CONTINUE_TRAILING_ITEMS = 5;

/**
 * マージ/DOMキー用の安定キー。会話グループでは代表 uri が新リプライで変わっても
 * threadRootUri は不変なので、同スレッドの二重表示を防げる。
 */
export const feedKey = (item: FeedItem) => item.conversation?.threadRootUri ?? item.uri;
/** アイテムが内包する全投稿（会話バブル・返信元・bot返信を含む）。楽観突合・author記憶に使う。 */
export const feedPosts = (item: FeedItem): PostView[] =>
	item.conversation
		? [item.conversation.root, ...item.conversation.bubbles.map((b) => b.post)]
		: [item, item.replyParent, item.botReply].filter((p): p is PostView => Boolean(p));
/** feedPosts の uri 版。 */
export const feedUris = (item: FeedItem): string[] => feedPosts(item).map((p) => p.uri);

/** 楽観返信を会話カードの末尾バブルとして足す。depth は返信元バブルのひとつ下。 */
function withPendingBubbles(item: FeedItem, pending: FeedItem[]): FeedItem {
	const conversation = item.conversation!;
	const depthOf = (post: FeedItem) =>
		(conversation.bubbles.find((b) => b.post.uri === post.replyParent?.uri)?.depth ?? 0) + 1;
	return {
		...item,
		conversation: {
			...conversation,
			bubbles: [
				...conversation.bubbles,
				...pending.map((post) => ({ post, depth: depthOf(post) })),
			],
			totalCount: conversation.totalCount + pending.length,
		},
	};
}

/** 新着リプライ・自分の投稿があるスレッドを、サーバーが返した位置へ挿し直す。 */
function repositionThreads(list: FeedItem[], page: FeedItem[], keys: Set<string>): FeedItem[] {
	const rank = new Map(page.map((item, index) => [feedKey(item), index]));
	const moving = page.filter((item) => keys.has(feedKey(item)));
	const result = list.filter((item) => !keys.has(feedKey(item)));
	// 後ろから挿すことで、移動するスレッド同士もサーバー順になる。
	for (const item of moving.reverse()) {
		const target = rank.get(feedKey(item))!;
		// loadMore で足したアイテムはページ1に居ない＝より古いので、後ろ扱いにする。
		const at = result.findIndex((entry) => (rank.get(feedKey(entry)) ?? Infinity) > target);
		result.splice(at < 0 ? result.length : at, 0, item);
	}
	return result;
}

/**
 * Shared feed state for timeline/affirmation/profile tabs.
 * refresh() merges page 1 by thread key, moving threads with new replies to the
 * server order while updating reactions and bot replies in place.
 */
export class Feed {
	items = $state<FeedItem[]>([]);
	cursor = $state<string | undefined>(undefined);
	hasMore = $state(false);
	loading = $state(false);
	error = $state('');
	botActor = $state<ActorView>();
	readonly entry = new EntryMotion();
	get newItemsVersion() {
		return this.entry.version;
	}
	#fetcher: (cursor?: string) => Promise<Page<FeedItem>>;
	#optimisticFilter: (item: FeedItem) => boolean;
	#unread: UnreadView | undefined;
	#ranges: FeedReadRanges | undefined;
	#rangesView: ReadRangesView | undefined;
	#seen = new Set<string>();
	/** 前回の読み残しの最初のカードが見えた（FEED-14）。 */
	continueReached = $state(false);
	#refreshing = false;
	#loadRequest = 0;
	constructor(
		fetcher: (cursor?: string) => Promise<Page<FeedItem>>,
		optimisticFilter: (item: FeedItem) => boolean = () => true,
		watermark?: ReadWatermark,
		readRanges?: FeedReadRanges,
	) {
		this.#fetcher = fetcher;
		this.#optimisticFilter = optimisticFilter;
		// 既読基準はこのインスタンスを作った時点で凍結する。load() は画面ごとに複数回
		// 走る（onMount + oauthReady）ので、凍結を load() 側に置くとマークが即消える。
		this.#unread = watermark?.openView();
		this.#ranges = readRanges;
		this.#rangesView = readRanges?.openView();
	}
	/** 読んだ範囲で既読を持つタブか（FEED-13）。区切り線と「前回の続きへ」を出す。 */
	get resumable() {
		return Boolean(this.#rangesView?.active);
	}
	/** 開いた時点で読んだ範囲に入っていたか。区切り線の位置に使う。 */
	isReadAtOpen(item: FeedItem) {
		const position = positionOf(item);
		return Boolean(position && this.#rangesView?.isRead(position));
	}
	/**
	 * 前回の読み残しの最も古いカード（「前回の続きへ」の移動先）。読み残しがなければ null、
	 * 読み残しの終わりをまだ読み込んでいなければ undefined。
	 */
	continueTarget(): FeedItem | null | undefined {
		const span = this.#continueSpan();
		return span && span.oldest;
	}
	/**
	 * 最新の読んだ範囲のすぐ下に続く読み残し。oldest はその最も古いカード、after はその下で
	 * 開いた時点に読んでいたカード（一覧の終わりまで読み残しなら undefined）。
	 * 最初の候補が読んだ範囲に入っていれば、間に投稿が無かったので null。
	 */
	#continueSpan(): { oldest: FeedItem; after?: FeedItem } | null | undefined {
		const below = this.#rangesView?.continueBelow;
		if (!below) return null;
		let oldest: FeedItem | undefined;
		for (const item of this.items) {
			const position = positionOf(item);
			if (!position || !isNewerPosition(below, position)) continue;
			if (this.isReadAtOpen(item)) return oldest ? { oldest, after: item } : null;
			oldest = item;
		}
		if (this.hasMore) return undefined;
		return oldest ? { oldest } : null;
	}
	/**
	 * 「ここまで読んだ」の区切り線を置くカードのキー（FEED-14）。線は1本だけで、前回の読み残しが
	 * あればその最も古いカードの直後、なければ未読のカードが終わって既読が始まる最初の位置。
	 * 読み残しの終わりが未読込のあいだは、後で線が下へ移らないよう出さない。
	 */
	readDividerBefore(selfDid?: string): string | undefined {
		if (!this.resumable) return undefined;
		const span = this.#continueSpan();
		if (span) return span.after && feedKey(span.after);
		if (span === undefined) return undefined;
		let pendingUnread = false;
		for (const item of this.visibleItems) {
			if (this.isReadAtOpen(item)) {
				if (pendingUnread) return feedKey(item);
			} else if (this.isUnread(item, selfDid)) pendingUnread = true;
		}
		return undefined;
	}
	/**
	 * 読み残しの終わりが読み込まれるまで、続きを最大 CONTINUE_MAX_PAGES ページ取得し、
	 * 読み残しの最も古いカードを返す。間に投稿が無かった場合は、前回最後に読んだすぐ下の
	 * カードを返す。見つからなければ null。
	 */
	async loadUntilContinue(): Promise<FeedItem | null> {
		for (let page = 0; ; page++) {
			const span = this.#continueSpan();
			if (span !== undefined) {
				const target = span ? span.oldest : this.#firstBelow();
				if (!target) return null;
				// 一覧の末尾だと線を画面の下の方まで上げられないので、下に続きを1ページ足してから返す。
				const after = this.items.length - 1 - this.items.indexOf(target);
				if (after < CONTINUE_TRAILING_ITEMS && this.cursor) await this.loadMore();
				return target;
			}
			if (page >= CONTINUE_MAX_PAGES || !this.cursor) return null;
			const before = this.items.length;
			await this.loadMore();
			if (this.error || this.items.length === before) return null;
		}
	}
	/** 最新の読んだ範囲より古い最初のカード。 */
	#firstBelow(): FeedItem | undefined {
		const below = this.#rangesView?.continueBelow;
		if (!below) return undefined;
		return this.items.find((item) => {
			const position = positionOf(item);
			return position && isNewerPosition(below, position);
		});
	}
	/**
	 * カードが画面に見えた。続けて見えたカード（以前から読んでいたものを含む）の並びを
	 * 1つの範囲として保存する。見ていないカードを挟むと範囲は分かれる。
	 */
	markSeen(item: FeedItem) {
		if (!this.#ranges || item.optimisticState) return;
		const key = feedKey(item);
		if (this.#seen.has(key)) return;
		this.#seen.add(key);
		const target = this.continueTarget();
		if (target && feedKey(target) === key) this.continueReached = true;
		const runs: ReadRange[] = [];
		let run: { newest: ReadPosition; oldest: ReadPosition; fresh: boolean } | undefined;
		const flush = () => {
			if (run?.fresh) runs.push({ newest: run.newest, oldest: run.oldest });
			run = undefined;
		};
		for (const entry of this.items) {
			const position = positionOf(entry);
			if (!position) continue;
			const seen = this.#seen.has(feedKey(entry));
			if (!seen && !this.#ranges.isReadNow(position)) {
				flush();
				continue;
			}
			if (!run) run = { newest: position, oldest: position, fresh: seen };
			else {
				if (isNewerPosition(position, run.newest)) run.newest = position;
				if (isNewerPosition(run.oldest, position)) run.oldest = position;
				run.fresh ||= seen;
			}
		}
		flush();
		this.#ranges.add(runs);
	}
	/**
	 * 楽観投稿を「会話カードへ合流させる返信」と「単独カードとして先頭へ出すもの」に振り分ける。
	 * 既にサーバー側のアイテムに含まれているものは捨てる（次の reconcile で消える）。
	 * 返信を単独カードにすると、確定した瞬間にそれが消えて元スレッドは元の位置のまま——
	 * つまり「返信したらスレッドごと消えた」ように見えるので、合流させる。
	 */
	#splitPending() {
		const merged = new Map<string, FeedItem[]>();
		const standalone: FeedItem[] = [];
		const indexed = new Set(this.items.flatMap(feedUris));
		// group 形式ならスレッド内のどのバブルへの返信でも同じカードへ合流できる。
		// group 非対応の応答も混ざり得るため、全形式について「今見えている投稿」を引ける
		// ようにしておく。reply.root だけを見ると、通常形式のカードやネスト返信を拾えない。
		const containingItem = new Map<string, FeedItem>();
		for (const item of this.items) {
			containingItem.set(feedKey(item), item);
			for (const uri of feedUris(item)) containingItem.set(uri, item);
		}
		for (const pending of optimisticPosts.items) {
			if (indexed.has(pending.uri)) continue;
			const reply = pending.reply;
			const target = reply
				? (containingItem.get(reply.parent.uri) ?? containingItem.get(reply.root.uri))
				: undefined;
			if (target?.conversation) {
				const key = feedKey(target);
				merged.set(key, [...(merged.get(key) ?? []), pending]);
			} else if (target || this.#optimisticFilter(pending)) {
				// 通常形式では会話バブルへ変換できないので、返信元つきの単独カードで先頭へ出す。
				// ホームは通常「返信を単独表示しない」が、画面内で今返信したものだけは例外。
				standalone.push(pending);
			}
		}
		return { merged, standalone };
	}
	get visibleItems() {
		const { merged, standalone } = this.#splitPending();
		if (!merged.size) return [...standalone, ...this.items];
		// 合流したスレッドは最新の活動になったので、サーバーの並びに先回りして先頭へ出す。
		const touched = this.items.filter((item) => merged.has(feedKey(item)));
		const rest = this.items.filter((item) => !merged.has(feedKey(item)));
		return [
			...standalone,
			...touched.map((item) => withPendingBubbles(item, merged.get(feedKey(item))!)),
			...rest,
		];
	}
	hasOptimistic() {
		const { merged, standalone } = this.#splitPending();
		return Boolean(merged.size || standalone.length);
	}
	/**
	 * 未読マーク対象か。マークはスレッド単位（カード1枚に1本）なので、判定も代表投稿
	 * （＝そのスレッドの最新の人間投稿）で行う。楽観カードと自分の投稿には付けない。
	 */
	isUnread(item: FeedItem, selfDid?: string) {
		if (this.#rangesView) {
			return Boolean(
				this.#rangesView.active &&
				!item.optimisticState &&
				item.author.did !== selfDid &&
				!this.isReadAtOpen(item),
			);
		}
		return Boolean(
			this.#unread &&
			!item.optimisticState &&
			item.author.did !== selfDid &&
			this.#unread.isUnread(item),
		);
	}
	isEntering(item: FeedItem) {
		return this.entry.keys.has(feedKey(item));
	}
	isPostEntering(uri: string) {
		return this.entry.uris.has(uri);
	}
	#markEntering(items: FeedItem[], postUris: string[]) {
		this.entry.mark(items.map(feedKey), postUris);
	}
	async load() {
		const request = ++this.#loadRequest;
		this.loading = true;
		try {
			const page = await this.#fetcher();
			void postTranslations.prepare(page.items);
			optimisticPosts.reconcile(page.items.flatMap(feedPosts));
			if (request !== this.#loadRequest) return;
			this.items = page.items;
			// 表示した最新分までを既読にする。未読マークは凍結した基準で判定するので消えない。
			this.#unread?.advance(page.items[0]);
			// 読んだ範囲は表示で進める（FEED-13）。ここでは初めての端末の基準だけを決める。
			this.#ranges?.initialize(page.items[0] && positionOf(page.items[0]));
			this.botActor = page.botActor ?? this.botActor;
			this.cursor = page.cursor;
			this.hasMore = page.hasMore;
			this.error = '';
		} catch (e) {
			if (request !== this.#loadRequest) return;
			this.error = message(e, m.loadFailed());
		} finally {
			if (request === this.#loadRequest) this.loading = false;
		}
	}
	async loadMore() {
		if (!this.cursor || this.loading) return;
		this.loading = true;
		this.error = '';
		try {
			const page = await this.#fetcher(this.cursor);
			void postTranslations.prepare(page.items);
			optimisticPosts.reconcile(page.items.flatMap(feedPosts));
			const seen = new Set(this.items.map(feedKey));
			const unseen = page.items.filter((p) => !seen.has(feedKey(p)));
			this.items = [...this.items, ...unseen];
			this.botActor = page.botActor ?? this.botActor;
			this.cursor = page.cursor;
			this.hasMore = page.hasMore;
			this.error = '';
		} catch (e) {
			this.error = message(e, m.loadFailed());
		} finally {
			this.loading = false;
		}
	}
	/** 自動の読み直しで新しく届いた投稿を返す（UI-12の新着の音に使う）。 */
	async refresh(): Promise<FeedArrival[] | undefined> {
		if (this.#refreshing || this.loading) return;
		this.#refreshing = true;
		try {
			const page = await this.#fetcher();
			void postTranslations.prepare(page.items);
			const previousPostUris = new Set(this.items.flatMap(feedUris));
			// 確定URIへ更新済みの楽観投稿は既に登場演出を済ませているため、再演出しない。
			const optimisticUris = new Set(optimisticPosts.items.map((item) => item.uri));
			optimisticPosts.reconcile(page.items.flatMap(feedPosts));
			// スレッドキーでマージし、代表（最新の人間投稿）が変わったスレッドは
			// サーバー順へ移動する。リアクションやbot返信だけの更新では位置を変えない。
			const incoming = new Map(page.items.map((i) => [feedKey(i), i]));
			const previous = new Map(this.items.map((item) => [feedKey(item), item]));
			const fresh = page.items.filter((item) => !previous.has(feedKey(item)));
			const moving = new Set(
				page.items.filter((item) => previous.get(feedKey(item))?.uri !== item.uri).map(feedKey),
			);
			const followedKey = postFollow.current?.threadRootUri;
			if (followedKey && incoming.has(followedKey)) moving.add(followedKey);
			const visuallyFresh = fresh.filter(
				(item) => !feedUris(item).some((uri) => optimisticUris.has(uri)),
			);
			const freshPosts = page.items
				.flatMap(feedPosts)
				.filter((post) => !previousPostUris.has(post.uri) && !optimisticUris.has(post.uri));
			const freshPostUris = freshPosts.map((post) => post.uri);
			this.items = repositionThreads(
				[...fresh, ...this.items.map((i) => incoming.get(feedKey(i)) ?? i)],
				page.items,
				moving,
			);
			this.#markEntering(visuallyFresh, freshPostUris);
			this.#unread?.advance(page.items[0]);
			this.#ranges?.initialize(page.items[0] && positionOf(page.items[0]));
			this.botActor = page.botActor ?? this.botActor;
			if (!this.cursor) {
				this.cursor = page.cursor;
				this.hasMore = page.hasMore;
			}
			this.error = '';
			return freshPosts.map((post) => ({ uri: post.uri, authorDid: post.author.did }));
		} catch {
			// background refresh failures stay silent; the next tick retries
		} finally {
			this.#refreshing = false;
		}
	}
	removePost(uri: string) {
		this.items = this.items.flatMap((item) => {
			if (item.conversation) {
				// ルート削除はスレッドを非共有化するので、会話ごと除去。
				if (item.conversation.root.uri === uri) return [];
				const bubbles = item.conversation.bubbles.filter((b) => b.post.uri !== uri);
				if (bubbles.length === item.conversation.bubbles.length) return [item];
				const removed = item.conversation.bubbles.length - bubbles.length;
				return [
					{
						...item,
						conversation: {
							...item.conversation,
							bubbles,
							totalCount: Math.max(1, item.conversation.totalCount - removed),
						},
					},
				];
			}
			if (item.uri === uri) return [];
			return [
				{
					...item,
					...(item.replyParent?.uri === uri ? { replyParent: undefined } : {}),
					...(item.botReply?.uri === uri ? { botReply: undefined, botReplyState: undefined } : {}),
				},
			];
		});
	}
	/** 投稿直後は bot の返信完了後もリアクションの到着を短い間隔で確認する。 */
	hasRecentPostFor(did?: string, windowMs = 180_000) {
		if (!did) return false;
		const now = Date.now();
		return this.items.flatMap(feedPosts).some((post) => {
			const age = now - new Date(post.createdAt).valueOf();
			return post.author.did === did && age >= 0 && age < windowMs;
		});
	}
	/** true while one of `did`'s recent posts is still waiting for botたん */
	hasPendingFor(did?: string, windowMs = 180_000) {
		if (!did) return false;
		const now = Date.now();
		return this.items.some((i) => {
			const state = i.conversation?.awaitingBotReply ?? i.botReplyState;
			return (
				i.author.did === did &&
				(state === 'pending' || state === 'processing') &&
				now - new Date(i.createdAt).valueOf() < windowMs
			);
		});
	}
}
