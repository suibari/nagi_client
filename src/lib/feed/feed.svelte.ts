import { EntryMotion } from './entry-motion.svelte';
import type { ActorView, FeedItem, Page, PostView, SincePage } from '$lib/api/types';
import { m } from '$lib/i18n/i18n.svelte';
import {
	isNewerPosition,
	type ReadPosition,
	type ReadWatermark,
	type UnreadView,
} from '$lib/unread/watermark.svelte';
import type { FeedReadPoint, ReadPointView } from './read-point.svelte';
import { positionToken } from './position-token';
import { optimisticPosts } from './optimistic-posts.svelte';
import { postFollow } from './post-follow.svelte';
import { postTranslations } from '$lib/i18n/postTranslations.svelte';
import type { FeedArrival } from '$lib/sound/arrivals';

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
const positionOf = (item: FeedItem): ReadPosition | undefined =>
	Number.isNaN(Date.parse(item.indexedAt))
		? undefined
		: { indexedAt: item.indexedAt, uri: item.uri };
/** 「前回の続きへ」で境目の下に添えるカードの枚数。線を画面の下の方まで上げる余白になる。 */
export const CONTINUE_TRAILING_ITEMS = 5;

/** 位置（since）から時系列を取る（API-30）。since は位置トークン。 */
export type SinceFetcher = (since: string, trailing: number) => Promise<SincePage>;

/**
 * 先頭の区間と、「前回の続きへ」で移った区間のあいだ（FEED-14）。一覧は1本の配列のまま持ち、
 * あいだはすぐ下（移った区間の最も新しい）カードのキーと、両側の続きのカーソルで表す。
 */
export type FeedGap = {
	belowKey: string;
	/** 先頭の区間の下への続き（通常の cursor）。 */
	headCursor?: string;
	/** 移った区間の上への続き（位置トークン）。 */
	newerCursor?: string;
	loading: boolean;
	failed: boolean;
};
export type GapDirection = 'newer' | 'older';
/**
 * 「前回の続き」の案内の状態（FEED-14の状態遷移表）。案内なしは状態ではなく、
 * continueTarget が null であることで表す。保存はせず、次に開いたときは1点から決まる。
 */
export type ContinuePhase = 'offered' | 'loading' | 'failed' | 'arrived' | 'done';
type FillResult = 'added' | 'joined' | 'empty' | 'stuck';

const keysOf = (items: FeedItem[]) => new Set(items.map(feedKey));
/** a が b 以前（同じか古い）の位置か。 */
const atOrBefore = (a: FeedItem | undefined, b: FeedItem | undefined) => {
	const left = a && positionOf(a);
	const right = b && positionOf(b);
	return Boolean(left && right && !isNewerPosition(left, right));
};
/** 位置からの取得の応答か。since を知らない古い AppView は trailing を返さない。 */
function assertSincePage(page: SincePage) {
	if (!Array.isArray(page?.trailing) || !Array.isArray(page?.items))
		throw new Error('The AppView did not return a page from the saved position');
}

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
	#fetchSince: SinceFetcher | undefined;
	#optimisticFilter: (item: FeedItem) => boolean;
	#unread: UnreadView | undefined;
	#point: FeedReadPoint | undefined;
	#pointView: ReadPointView | undefined;
	#seen = new Set<string>();
	/** 「前回の続き」の案内の状態（FEED-14）。 */
	continuePhase = $state<ContinuePhase>('offered');
	/** 失敗の状態で出す文言。 */
	continueError = $state('');
	/** 先頭の区間と移った区間のあいだ。つながっていれば undefined。 */
	gap = $state<FeedGap | undefined>(undefined);
	#refreshing = false;
	#loadRequest = 0;
	/** 位置からの取得で一覧の下側が移った区間になった。読み直しで cursor を取り替えない。 */
	#jumped = false;
	/** 進行中の取得（load・loadMore・前回の続き）。前回の続きはこれを待ってから始める。 */
	#busy: Promise<void> | undefined;
	constructor(
		fetcher: (cursor?: string) => Promise<Page<FeedItem>>,
		optimisticFilter: (item: FeedItem) => boolean = () => true,
		watermark?: ReadWatermark,
		readPoint?: FeedReadPoint,
		fetchSince?: SinceFetcher,
	) {
		this.#fetcher = fetcher;
		this.#fetchSince = fetchSince;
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
		// 開いた時点の1点が無ければ（空のフィードで始めた端末）、境目も無い。
		if (!this.resumable || !this.#pointView?.baseline) return null;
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
	/** 進行中の取得が終わるのを待つ。 */
	async #idle() {
		while (this.#busy) await this.#busy;
	}
	/** 取得を1つずつ進める。loading の間は無限スクロールと読み直しが止まる。 */
	#exclusive<T>(run: () => Promise<T>): Promise<T> {
		this.loading = true;
		const task = run().finally(() => {
			this.loading = false;
			if (this.#busy === settled) this.#busy = undefined;
		});
		const settled: Promise<void> = task.then(
			() => undefined,
			() => undefined,
		);
		this.#busy = settled;
		return task;
	}
	/**
	 * 「前回の続きへ」（FEED-14）。境目が未読込なら、開いた時点の1点から境目の前後を1往復で取り、
	 * 境目の下のカード（前回読んだ最初のカード）を返す。境目より古いカードが無ければ null。
	 * 取得の間は取得中、失敗したら失敗の状態にして例外を投げる。取得できたら案内中に戻すので、
	 * 移った呼び出し側が arrive() で到達にする。無限スクロールの取得中なら終わるのを待つ。
	 */
	async continueToReadPoint(): Promise<FeedItem | null> {
		if (this.continuePhase === 'offered' || this.continuePhase === 'failed')
			this.continuePhase = 'loading';
		try {
			const target = await this.#continueToReadPoint();
			if (this.continuePhase === 'loading') this.continuePhase = 'offered';
			return target;
		} catch (error) {
			if (this.continuePhase === 'loading') this.continuePhase = 'failed';
			throw error;
		}
	}
	async #continueToReadPoint(): Promise<FeedItem | null> {
		await this.#idle();
		return this.#exclusive(async () => {
			let boundary = this.#boundary();
			if (boundary === undefined) {
				await this.#jump();
				boundary = this.#boundary();
			}
			// 位置以前のカードが除外などで1枚も返らなかったら、続きの位置が進む限り下へ探す。
			while (boundary === undefined && this.cursor) {
				const before = this.cursor;
				await this.#appendOlder();
				if (this.cursor === before) break;
				boundary = this.#boundary();
			}
			if (!boundary) return null;
			// 一覧の末尾だと線を画面の下の方まで上げられないので、下に続きを1ページ足す。
			const after = this.items.length - 1 - this.items.indexOf(boundary);
			if (after < CONTINUE_TRAILING_ITEMS && this.cursor)
				await this.#appendOlder().catch(() => undefined);
			return boundary;
		});
	}
	/** 開いた時点の1点の位置から、境目の前後を取って一覧の下につなぐ。 */
	async #jump() {
		const baseline = this.#pointView?.baseline;
		if (!baseline || !this.#fetchSince) throw new Error('There is no saved position to return to');
		const page = await this.#fetchSince(positionToken(baseline), CONTINUE_TRAILING_ITEMS);
		assertSincePage(page);
		this.#accept([...page.items, ...page.trailing], page.botActor);
		const newer = [...page.items].reverse();
		const head = this.items;
		const headKeys = keysOf(head);
		const seen = new Set<string>();
		const rest = [...newer, ...page.trailing].filter((item) => {
			const key = feedKey(item);
			if (headKeys.has(key) || seen.has(key)) return false;
			seen.add(key);
			return true;
		});
		const connected = !page.hasNewer || this.#touchesHead(head, newer);
		this.#jumped = true;
		if (!rest.length) return;
		this.items = [...head, ...rest];
		this.gap = connected
			? undefined
			: {
					belowKey: feedKey(rest[0]),
					headCursor: this.cursor,
					newerCursor: page.newerCursor,
					loading: false,
					failed: false,
				};
		this.cursor = page.cursor;
		this.hasMore = page.hasMore;
	}
	/** 取得したカードの翻訳の準備と楽観投稿の突き合わせ。 */
	#accept(items: FeedItem[], botActor?: ActorView) {
		void postTranslations.prepare(items);
		optimisticPosts.reconcile(items.flatMap(feedPosts));
		this.botActor = botActor ?? this.botActor;
	}
	/** 新しい順の newer が先頭の区間に届いているか（同じカードがある、または位置が先頭の区間の末尾以上）。 */
	#touchesHead(head: FeedItem[], newer: FeedItem[]) {
		const headKeys = keysOf(head);
		return newer.some((item) => headKeys.has(feedKey(item))) || atOrBefore(head.at(-1), newer[0]);
	}
	#segments(gap: FeedGap) {
		const index = this.items.findIndex((item) => feedKey(item) === gap.belowKey);
		const at = index < 0 ? this.items.length : index;
		return { head: this.items.slice(0, at), resume: this.items.slice(at) };
	}
	/**
	 * あいだを読み込む（FEED-14）。newer は移った区間の上へ、older は先頭の区間の下へ足す。
	 * 区間が重なったら重複を除いてつなぎ、あいだを消す。カードが増えなくても続きの位置が
	 * 進めば続けて取る。何か変わったら true。失敗したら例外を投げ、あいだに失敗を残す。
	 * beforeChange は、取得が返って一覧とあいだを書き換える直前に呼ぶ。
	 */
	async fillGap(direction: GapDirection, beforeChange: () => void = () => {}): Promise<boolean> {
		const gap = this.gap;
		if (!gap || gap.loading) return false;
		gap.loading = true;
		gap.failed = false;
		try {
			for (;;) {
				const result =
					direction === 'newer'
						? await this.#fillNewer(gap, beforeChange)
						: await this.#fillOlder(gap, beforeChange);
				if (result === 'added' || result === 'joined') return true;
				if (result === 'stuck' || this.gap !== gap) return false;
			}
		} catch (error) {
			gap.failed = true;
			throw error;
		} finally {
			gap.loading = false;
		}
	}
	async #fillNewer(gap: FeedGap, beforeChange: () => void): Promise<FillResult> {
		if (!gap.newerCursor || !this.#fetchSince) return this.#join(gap, beforeChange);
		const page = await this.#fetchSince(gap.newerCursor, 0);
		assertSincePage(page);
		if (this.gap !== gap) return 'stuck';
		this.#accept(page.items, page.botActor);
		beforeChange();
		const { head, resume } = this.#segments(gap);
		const known = keysOf([...head, ...resume]);
		const newer = [...page.items].reverse();
		const insert = newer.filter((item) => !known.has(feedKey(item)));
		this.items = [...head, ...insert, ...resume];
		if (!page.hasNewer || this.#touchesHead(head, newer)) return this.#join(gap, beforeChange);
		const moved = page.newerCursor !== gap.newerCursor;
		gap.newerCursor = page.newerCursor;
		if (insert.length) {
			gap.belowKey = feedKey(insert[0]);
			return 'added';
		}
		return moved ? 'empty' : 'stuck';
	}
	async #fillOlder(gap: FeedGap, beforeChange: () => void): Promise<FillResult> {
		if (!gap.headCursor) return this.#join(gap, beforeChange);
		const page = await this.#fetcher(gap.headCursor);
		if (this.gap !== gap) return 'stuck';
		this.#accept(page.items, page.botActor);
		beforeChange();
		const { head, resume } = this.#segments(gap);
		const known = keysOf([...head, ...resume]);
		const resumeKeys = keysOf(resume);
		const insert = page.items.filter((item) => !known.has(feedKey(item)));
		this.items = [...head, ...insert, ...resume];
		if (
			!page.hasMore ||
			page.items.some((item) => resumeKeys.has(feedKey(item))) ||
			atOrBefore(page.items.at(-1), resume[0])
		)
			return this.#join(gap, beforeChange);
		const moved = page.cursor !== gap.headCursor;
		gap.headCursor = page.cursor;
		if (insert.length) return 'added';
		return moved ? 'empty' : 'stuck';
	}
	/** 区間がつながった。あいだを消し、すでに見たカードで1点を進め直す（FEED-13）。 */
	#join(gap: FeedGap, beforeChange: () => void): FillResult {
		beforeChange();
		if (this.gap === gap) this.gap = undefined;
		this.#advanceFromSeen();
		return 'joined';
	}
	/**
	 * あいだのすぐ下のカードが一覧から消えた、または読み直しで先頭へ移ったとき、
	 * 移った区間の次のカードをあいだの下にする。移った区間が空になればあいだも消す。
	 */
	#repairGap(previous: FeedItem[], moved: Set<string> = new Set()) {
		const gap = this.gap;
		if (!gap) return;
		const present = keysOf(this.items);
		if (present.has(gap.belowKey) && !moved.has(gap.belowKey)) return;
		const from = previous.findIndex((item) => feedKey(item) === gap.belowKey);
		const next = previous
			.slice(from < 0 ? previous.length : from + 1)
			.map(feedKey)
			.find((key) => present.has(key) && !moved.has(key));
		if (next) gap.belowKey = next;
		else this.gap = undefined;
	}
	/** 境目（または失敗の後の移動先）へ移った（FEED-14の到達）。完了の後は戻さない。 */
	arrive() {
		if (this.continuePhase !== 'done') this.continuePhase = 'arrived';
	}
	/**
	 * 案内を完了する（FEED-14）。「前回の続きへ」や失敗の表示を閉じたとき、到達の後に先頭へ
	 * 戻ったときに呼ぶ。1点を読み込んでいる先頭のカードまで進め、新着をすべて読んだものとする。
	 * 表示中の区切り線は動かさない。
	 */
	dismissContinue() {
		this.continuePhase = 'done';
		const top = this.items.map(positionOf).find(Boolean);
		if (top) this.#point?.advance(top);
	}
	/** 一覧の先頭のカードが見えている範囲に入った。到達の後なら完了にする（FEED-14、案B）。 */
	reachTop(): boolean {
		if (this.continuePhase !== 'arrived') return false;
		this.dismissContinue();
		return true;
	}
	/**
	 * 続きを読み込めなかった後の「読み込めたところへ移動」（FEED-31）。1点を読み込んでいる
	 * 最も古いカードまで進めて到達にし、そのカードを返す。
	 */
	moveToOldestLoaded(): FeedItem | undefined {
		this.arrive();
		const oldest = this.items.findLast((item) => positionOf(item));
		const position = oldest && positionOf(oldest);
		if (position) this.#point?.advance(position);
		return oldest;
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
		if (boundary && feedKey(boundary) === key && this.continuePhase !== 'done')
			this.continuePhase = 'arrived';
		this.#advanceFromSeen();
	}
	#advanceFromSeen() {
		if (!this.#point) return;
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
		// あいだの上（先頭の区間）は、つながるまで1点に効かない。
		const gap = this.gap;
		const gapAt = gap ? this.items.findIndex((entry) => feedKey(entry) === gap.belowKey) : -1;
		const floor = gapAt >= 0 && start >= gapAt ? gapAt : 0;
		let newest: ReadPosition | undefined;
		for (let i = start - 1; i >= floor; i--) {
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
	load() {
		const task = this.#load();
		this.#busy = task;
		void task.then(() => {
			if (this.#busy === task) this.#busy = undefined;
		});
		return task;
	}
	async #load() {
		const request = ++this.#loadRequest;
		this.loading = true;
		try {
			const page = await this.#fetcher();
			void postTranslations.prepare(page.items);
			optimisticPosts.reconcile(page.items.flatMap(feedPosts));
			if (request !== this.#loadRequest) return;
			this.items = page.items;
			this.gap = undefined;
			this.#jumped = false;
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
	/** 一覧の下へ続きを足す（無限スクロール）。取得中なら、その取得を待つ。 */
	async loadMore() {
		if (this.loading) return this.#busy;
		if (!this.cursor) return;
		this.error = '';
		return this.#exclusive(async () => {
			try {
				await this.#appendOlder();
			} catch (e) {
				this.error = message(e, m.loadFailed());
			}
		});
	}
	async #appendOlder() {
		const page = await this.#fetcher(this.cursor);
		this.#accept(page.items, page.botActor);
		const seen = keysOf(this.items);
		const unseen = page.items.filter((p) => !seen.has(feedKey(p)));
		this.items = [...this.items, ...unseen];
		this.cursor = page.cursor;
		this.hasMore = page.hasMore;
		this.error = '';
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
			const before = this.items;
			this.items = repositionThreads(
				[...fresh, ...before.map((i) => incoming.get(feedKey(i)) ?? i)],
				page.items,
				moving,
			);
			this.#repairGap(before, moving);
			this.#markEntering(visuallyFresh, freshPostUris);
			this.#unread?.advance(page.items[0]);
			this.#point?.initialize(page.items[0] && positionOf(page.items[0]));
			this.botActor = page.botActor ?? this.botActor;
			if (!this.cursor && !this.#jumped) {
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
		const before = this.items;
		this.items = before.flatMap((item) => {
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
		this.#repairGap(before);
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
