import { tick } from 'svelte';
import type { FailureText } from '$lib/errors/failure-message';

type PostFollowNotice = {
	/** 無いときは導線を出さず、message だけを伝える。 */
	href?: string;
	/** 投稿以外の操作の結果をそのまま伝える文。 */
	message?: string;
	/** 投稿はできたが、Bluesky への連携などで伝えることがある。 */
	warning?: string;
	/** Bluesky にだけ投稿したとき。導線は bsky.app を別タブで開き、文言も Bluesky 向けにする。 */
	bluesky?: boolean;
	/** 操作の失敗（UI-25）。赤系の文字で、読み上げる。 */
	error?: boolean;
	/** 失敗に稼働状況へのリンクを添える（UI-27）。投稿への導線の href とは別に持つ。 */
	statusLink?: boolean;
};

/** 同じ失敗の通知を出し直さない時間（UI-25）。 */
export const ERROR_NOTICE_COALESCE_MS = 60_000;
/** 失敗の種類ごとに、最後に通知した時刻。閉じても消さない。 */
const errorShownAt = new Map<string, number>();

/**
 * 投稿したあと、その投稿・返信へ画面を追従させるための状態。
 *
 * 投稿は「楽観カード → サーバー確定カード」と2段階で DOM が入れ替わり、会話グループでは
 * 確定時にスレッドカードごと位置が変わる。そのため送信直後に一度 scrollIntoView するだけでは
 * 追いつけず、差し替わった先を見失う（返信したスレッドが消えたように見える原因のひとつ）。
 * ここでは追従先を状態として持ち、リストが変わるたびに引き直す。
 */
type FollowTarget = {
	/** 楽観カードの識別子。確定 uri が入るまではこれで DOM を探す。 */
	optimisticKey: string;
	/** createPost が通ったあとの実 uri。 */
	uri?: string;
	/** 追従先を出せなかったときに見せる導線。 */
	href?: string;
	/** 会話グループのマージキー。Feed.refresh でサーバー順へ戻す対象にする。 */
	threadRootUri?: string;
};

const state = $state<{ notice?: PostFollowNotice; target?: FollowTarget }>({});

/** 投稿の AT-URI からスレッドページの相対 URL へ。追従できなかったときの導線に使う。 */
export function postHref(uri: string): string {
	const [did, collection, rkey] = uri.slice('at://'.length).split('/');
	// 3行日記はコレクションが違うので、スレッドページへ印を付けて渡す（URL の形は投稿と揃える）。
	return collection === TRILINES_DIARY
		? `/thread/${did}/${rkey}?${THREAD_DIARY_PARAM}`
		: `/thread/${did}/${rkey}`;
}

/** スレッドページで、ルートが3行日記であることを表すクエリ。 */
export const THREAD_DIARY_PARAM = 'diary';
const TRILINES_DIARY = 'com.suibari.trilinesat.diary';

/** スレッドページの URL からルートの AT-URI を組み立てる。 */
export function threadRootUriFromPage(did: string, rkey: string, search: URLSearchParams): string {
	const collection = search.has(THREAD_DIARY_PARAM) ? TRILINES_DIARY : 'com.suibari.nagi.post';
	return `at://${did}/${collection}/${rkey}`;
}

/** 記事として公開されたルート投稿は、本文と会話を一緒に読めるブログページへ。 */
export function postPageHref(post: { uri: string; article?: boolean; reply?: unknown }): string {
	if ((!post.article && !post.uri.includes('/site.standard.document/')) || post.reply)
		return postHref(post.uri);
	const [did, , rkey] = post.uri.slice('at://'.length).split('/');
	return `/blog/${did}/${rkey}`;
}

export const postFollowNotice = {
	get current() {
		return state.notice;
	},
	show(href: string) {
		// 先に出した警告は、追従できなかったときの導線に差し替えても消さない。
		const warning = state.notice?.warning;
		state.notice = { href, ...(warning ? { warning } : {}) };
	},
	/** 投稿は成功したが、モーダルを閉じたあとも伝えたい警告がある。 */
	warn(href: string, warning: string) {
		state.notice = { href, warning };
	},
	/** 投稿以外の操作の結果（削除したが Bluesky のコピーが残った、など）を伝える。 */
	notify(message: string) {
		state.notice = { message };
	},
	/**
	 * 操作の失敗を伝える（UI-25）。閉じるかページを移るまで残す。同じ key（操作と失敗の分類）は
	 * 最初の通知から60秒は出し直さない。投稿した投稿への導線を出しているときは置き換えない。
	 */
	notifyError(key: string, { message, statusLink }: FailureText) {
		const now = Date.now();
		const last = errorShownAt.get(key);
		if (last !== undefined && now - last < ERROR_NOTICE_COALESCE_MS) return;
		if (state.notice?.href) return;
		errorShownAt.set(key, now);
		state.notice = { message, statusLink, error: true };
	},
	/** 短い確認（URLをコピーした、など）。しばらくして、差し替わっていなければ消す。 */
	flash(message: string, duration = 3_000) {
		state.notice = { message };
		// state は深いプロキシになるので、代入したオブジェクトとの同一性では比べられない。
		const shown = state.notice;
		setTimeout(() => {
			if (state.notice === shown) state.notice = undefined;
		}, duration);
	},
	/** Bluesky にだけ投稿した（BSKY-09）。href は bsky.app の投稿。 */
	showBluesky(href: string, warning?: string) {
		state.notice = { href, bluesky: true, ...(warning ? { warning } : {}) };
	},
	clear() {
		state.notice = undefined;
	},
};

/** 追い続ける上限。AppView の取り込みが遅れても、いつまでも画面を動かさない。 */
const FOLLOW_TIMEOUT = 20_000;
/** 確定してからこの時間だけ待って、まだどこにも出ていなければ導線に切り替える。 */
const NOTICE_DELAY = 800;

let expiry: ReturnType<typeof setTimeout> | undefined;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
/** 直前に寄せたノード。同じノードへ二度寄せない（ユーザーのスクロールを奪わないため）。 */
let lastScrolled: Element | undefined;

function stop() {
	if (expiry) clearTimeout(expiry);
	if (noticeTimer) clearTimeout(noticeTimer);
	expiry = undefined;
	noticeTimer = undefined;
	lastScrolled = undefined;
	state.target = undefined;
}

export const postFollow = {
	get current() {
		return state.target;
	},
	/**
	 * 送信開始。楽観カードが出たらそこへ、サーバーが確定したらその投稿へ画面を寄せる。
	 * threadRootUri は返信のときだけ渡す（Feed.refresh の並べ直し対象になる）。
	 */
	begin(optimisticKey: string, options: { threadRootUri?: string } = {}) {
		postFollowNotice.clear();
		stop();
		state.target = { optimisticKey, ...options };
		expiry = setTimeout(stop, FOLLOW_TIMEOUT);
	},
	/** createPost が通った。ここで初めて実 uri と導線が決まる。 */
	settle(uri: string, href: string) {
		const target = state.target;
		if (!target) return;
		state.target = {
			...target,
			uri,
			href,
			threadRootUri: target.threadRootUri ?? uri,
		};
		// 表示中の画面に出せない投稿（検索タブ・通知画面など）は追従しようがないので、
		// 少し待ってから導線だけ出す。楽観カードへ既に寄せてあるなら何も出さない。
		noticeTimer = setTimeout(() => {
			if (!lastScrolled) {
				postFollowNotice.show(href);
				stop();
			}
		}, NOTICE_DELAY);
	},
	/** 投稿自体が失敗した。追従も導線も出さない。 */
	fail: stop,
	/** 画面を移ったなどで追従をやめる。 */
	cancel: stop,
	/** 確定した投稿へ寄せ終わった。 */
	finish: stop,
};

const scrollBehavior = (): ScrollBehavior =>
	window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

export function scrollToElement(element?: Element | null) {
	element?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
}

/**
 * 投稿1件の DOM。カードと内側のバブルが同じ uri を持つ場面があるので、内側
 * （＝ドキュメント順で最後の一致）を選ぶ。返信したときにカードの先頭ではなく
 * 自分の発言そのものへ寄るようにするため。
 */
function findPost(uri: string): Element | undefined {
	const nodes = document.querySelectorAll(`[data-post-uri="${CSS.escape(uri)}"]`);
	return nodes[nodes.length - 1];
}

function findOptimistic(key: string): Element | undefined {
	return document.querySelector(`[data-optimistic-key="${CSS.escape(key)}"]`) ?? undefined;
}

/**
 * 投稿直後の画面追従。deps（描画中のリスト）が変わるたびに追従先を引き直し、
 * 楽観カード → 確定カードの順に画面を寄せる。寄せるのは実質2回だけで、同じノードへは
 * 二度寄せない（ポーリング更新のたびに画面を引き戻さないため）。
 */
export function followPostedScroll(deps: () => unknown) {
	$effect(() => {
		deps();
		const target = state.target;
		if (!target) return;
		void tick().then(() => {
			const current = state.target;
			if (!current) return;
			const node =
				(current.uri ? findPost(current.uri) : undefined) ?? findOptimistic(current.optimisticKey);
			if (!node) return;
			if (node !== lastScrolled) {
				lastScrolled = node;
				scrollToElement(node);
			}
			// 楽観カードの外＝サーバーが返した確定表示。ここまで来たら追従は終わり。
			if (!node.closest('[data-optimistic-key]')) postFollow.finish();
		});
	});
}
