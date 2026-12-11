import { EntryMotion } from './entry-motion.svelte';
import type { ActorView, FeedItem, Page, PostView } from '$lib/api/types';
import { m } from '$lib/i18n/i18n.svelte';
import {
	isNewerPosition,
	type ReadPosition,
	type ReadWatermark,
	type UnreadView,
} from '$lib/unread/watermark.svelte';
import type { FeedReadPoint, ReadPointView } from './read-point.svelte';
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
	#point: FeedReadPoint | undefined;
	#pointView: ReadPointView | undefined;
	#seen = new Set<string>();
	/** 新着と既読の境目（前回読んだ最初のカード）が見えた（FEED-14）。 */
	continueReached = $state(false);
	#refreshing = false;
	#loadRequest = 0;
	constructor(
		fetcher: (cursor?: string) => Promise<Page<FeedItem>>,
		optimisticFilter: (item: FeedItem) => boolean = () => true,
		watermark?: ReadWatermark,
		readPoint?: FeedReadPoint,
	) {
		this.#fetcher = fetcher;
		this.#optimisticFilter = optimisticFilter;
		// 既読基準はこのインスタンスを作った時点で凍結する。load() は画面ごとに複数回
		// 走る（onMount + oauthReady）ので、凍結を load() 側に置くとマークが即消える。
		this.#unread = watermark?.openView();
		this.#point = readPoint;
		this.#pointView = readPoint?.openView();
	}
	/** 最新の既読の1点で既読を持つタブか（FEED-13）。区切り線と「前回の続きへ」を出す。 */
	get resumable() {
		return Boolean(this.#pointView?.active);
	}
	/** 開いた時点で既読だったか（1点以前か）。区切り線の位置に使う。 */
	isReadAtOpen(item: FeedItem) {
		const position = positionOf(item);
		return Boolean(position && this.#pointView?.isRead(position));
	}
	/** 開いた時点で既読だった最初のカード。まだ読み込んでいなければ undefined、一覧に無ければ null。 */
	#boundary(): FeedItem | null | undefined {
		const found = this.items.find((item) => this.isReadAtOpen(item));
		if (found) return found;
		return this.hasMore ? undefined : null;
	}
	/**
	 * 新着と既読の境目の下のカード（「前回の続きへ」の移動先、区切り線はその直前）。
	 * 開いた時点で新着（自分の投稿を除く）が無ければ null、境目をまだ読み込んでいなければ undefined。
	 */
	continueTarget(selfDid?: string): FeedItem | null | undefined {
		if (!this.resumable) return null;
		const boundary = this.#boundary();
		if (boundary === null) return null;
		const above = boundary ? this.items.slice(0, this.items.indexOf(boundary)) : this.items;
		if (!above.some((item) => this.isUnread(item, selfDid))) return null;
		return boundary;
	}
	/**
	 * 「ここまで読んだ」の区切り線を置くカードのキー（FEED-14）。線は新着と前回読んだカードの
	 * 間の1本だけ。境目が未読込のあいだは、後で線が動かないよう出さない。
	 */
	readDividerBefore(selfDid?: string): string | undefined {
		const target = this.continueTarget(selfDid);
		return target ? feedKey(target) : undefined;
	}
	/**
	 * 境目が読み込まれるまで、続きを最大 CONTINUE_MAX_PAGES ページ取得し、境目の下のカードを返す。
	 * 見つからなければ null。
	 */
	async loadUntilContinue(): Promise<FeedItem | null> {
		for (let page = 0; ; page++) {
			const boundary = this.#boundary();
			if (boundary !== undefined) {
				if (!boundary) return null;
				// 一覧の末尾だと線を画面の下の方まで上げられないので、下に続きを1ページ足してから返す。
				const after = this.items.length - 1 - this.items.indexOf(boundary);
				if (after < CONTINUE_TRAILING_ITEMS && this.cursor) await this.loadMore();
				return boundary;
			}
			if (page >= CONTINUE_MAX_PAGES || !this.cursor) return null;
			const before = this.items.length;
			await this.loadMore();
			if (this.error || this.items.length === before) return null;
		}
	}
	/**
	 * カードが画面に見えた。今の1点からつながって見えたカードのうち、一番新しいものまで1点を進める。
	 * 見ていないカードを挟むと、その上は進めない（飛び越えた新着は既読にしない）。
	 */
	markSeen(item: FeedItem) {
		if (!this.#point || item.optimisticState) return;
		const key = feedKey(item);
		if (this.#seen.has(key)) return;
		this.#seen.add(key);
		const boundary = this.#boundary();
		if (boundary && feedKey(boundary) === key) this.continueReached = true;
		const point = this.#point.current;
		let start = point
			? this.items.findIndex((entry) => {
					const position = positionOf(entry);
					return position && !isNewerPosition(position, point);
				})
			: -1;
		if (start < 0) {
			// 1点がまだ読み込まれていなければ、つながっているか分からないので進めない。
			if (this.hasMore) return;
			start = this.items.length;
		}
		let newest: ReadPosition | undefined;
		for (let i = start - 1; i >= 0; i--) {
			const entry = this.items[i];
			const position = positionOf(entry);
			if (!position) continue;
			if (!this.#seen.has(feedKey(entry))) break;
			if (!newest || isNewerPosition(position, newest)) newest = position;
		}
		if (newest) this.#point.advance(newest);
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
		if (this.#pointView) {
			return Boolean(
				this.#pointView.active &&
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
			// 最新の既読は表示で進める（FEED-13）。ここでは初めての端末の基準だけを決める。
			this.#point?.initialize(page.items[0] && positionOf(page.items[0]));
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
			this.#point?.initialize(page.items[0] && positionOf(page.items[0]));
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
