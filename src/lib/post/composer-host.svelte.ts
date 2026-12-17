import type { SharedContent } from '$lib/share-target/store';
import type { PostScope } from './scope';
import type { NewsView, PostView, RadioTrack, StrongRef } from '$lib/api/types';
import type { BskyPostCardView } from '$lib/bsky/mapView';

export type ReplyTarget = {
	root: { uri: string; cid: string };
	parent: { uri: string; cid: string };
	post: PostView;
};

/** 編集する3行日記。ポストモーダルを3行日記タブだけにして開く。 */
export type TrilinesEditTarget = {
	uri: string;
	cid: string;
	post: PostView;
};

export type QuoteTarget = {
	uri: string;
	cid: string;
	post?: PostView;
	news?: NewsView;
	/**
	 * botたんラジオの1回。引用先のレコード（com.suibari.nagi.radio）は投稿するときに作るので、
	 * それまで uri / cid は空。キャンセルすれば何も残らない。
	 */
	radio?: RadioTrack;
};

/** Bluesky 投稿への返信・引用。Bluesky にだけ投稿する（BSKY-09）。 */
export type BskyComposeTarget = {
	kind: 'reply' | 'quote';
	post: BskyPostCardView;
	/** 返信先のスレッドの先頭と、直接の返信先。引用では使わない。 */
	root: StrongRef;
	parent: StrongRef;
};

export type SeedImage = { file: File; alt: string };

/**
 * ポストモーダルの開閉と、「いま見ているフィード」の文脈。
 *
 * モーダルは +layout.svelte に1つだけ常駐する（Composer を {#if} で作り直すと
 * ImageAttachmentEditor がアンマウント時に Object URL を解放してしまい、
 * 添付画像と書きかけが消えるため）。開閉は表示の切り替えだけで行う。
 */
class ComposerHost {
	shared = $state<SharedContent | undefined>(undefined);

	showShared(content: SharedContent) {
		this.shared = content;
		this.show('feed');
	}

	open = $state(false);
	/** 開いた文脈での既定の投稿範囲。ホームは従来どおりこっそりを既定にする。 */
	defaultScope = $state<PostScope>('feed');
	replyTarget = $state<ReplyTarget | undefined>(undefined);
	quoteTarget = $state<QuoteTarget | undefined>(undefined);
	trilinesEditTarget = $state<TrilinesEditTarget | undefined>(undefined);
	bskyTarget = $state<BskyComposeTarget | undefined>(undefined);
	/**
	 * 開くときに本文へ差し込む文（アドカレのシェアなど）。PostModal が受け取って本文へ移し、
	 * すぐに消す。書きかけがあれば消さずに後ろへ足す。
	 */
	seedText = $state<string | undefined>(undefined);

	/**
	 * 開くときに添付する画像（いまのbotたんの画像など、UI-18）。PostModal が Composer へ渡して
	 * すぐに消す。本文の差し込み（seedText）より先に渡す。
	 */
	seedImages = $state<SeedImage[] | undefined>(undefined);

	/** 画像を添付し、本文を入れた状態で通常のポストとして開く。 */
	showWithImages(text: string, images: SeedImage[]) {
		this.seedImages = images;
		this.showWithText(text);
	}

	/** 本文を入れた状態で、通常のポストとして開く。URL はリンクカードになる。 */
	showWithText(text: string) {
		this.replyTarget = undefined;
		this.quoteTarget = undefined;
		this.seedText = text;
		this.show('feed');
	}

	/** 開くときに選ぶタブ。端末に残す前回のタブは書き換えない。PostModal が受け取ってすぐに消す。 */
	seedMode = $state<'diary' | undefined>(undefined);

	/** 3行日記のタブで開く（初週の案内、PROFILE-21）。 */
	showDiary() {
		this.replyTarget = undefined;
		this.quoteTarget = undefined;
		this.seedMode = 'diary';
		this.show('feed');
	}

	show(defaultScope: PostScope = 'feed') {
		this.defaultScope = defaultScope;
		this.trilinesEditTarget = undefined;
		this.bskyTarget = undefined;
		this.open = true;
	}

	openReply(post: PostView, defaultScope: PostScope = 'feed') {
		const subject = { uri: post.uri, cid: post.cid };
		this.replyTarget = {
			root: post.reply?.root ?? subject,
			parent: subject,
			post,
		};
		this.quoteTarget = undefined;
		this.defaultScope = defaultScope;
		this.trilinesEditTarget = undefined;
		this.bskyTarget = undefined;
		this.open = true;
	}

	openQuote(post: PostView, defaultScope: PostScope = 'feed') {
		this.quoteTarget = {
			uri: post.uri,
			cid: post.cid,
			post,
		};
		this.replyTarget = undefined;
		this.defaultScope = defaultScope;
		this.trilinesEditTarget = undefined;
		this.bskyTarget = undefined;
		this.open = true;
	}

	openQuoteNews(news: NewsView, defaultScope: PostScope = 'feed') {
		this.quoteTarget = {
			uri: news.uri,
			cid: news.cid,
			news,
		};
		this.replyTarget = undefined;
		this.defaultScope = defaultScope;
		this.trilinesEditTarget = undefined;
		this.bskyTarget = undefined;
		this.open = true;
	}

	/** botたんラジオの1回を引用して書く。ニュースの「コメント」と同じ形。 */
	openQuoteRadio(radio: RadioTrack, defaultScope: PostScope = 'feed') {
		this.quoteTarget = { uri: '', cid: '', radio };
		this.replyTarget = undefined;
		this.defaultScope = defaultScope;
		this.trilinesEditTarget = undefined;
		this.bskyTarget = undefined;
		this.open = true;
	}

	openBskyReply(post: BskyPostCardView) {
		const parent = { uri: post.uri, cid: post.cid };
		const reply = (post.raw.record as { reply?: { root?: StrongRef } }).reply;
		this.bskyTarget = { kind: 'reply', post, root: reply?.root ?? parent, parent };
		this.open = true;
	}

	openBskyQuote(post: BskyPostCardView) {
		const subject = { uri: post.uri, cid: post.cid };
		this.bskyTarget = { kind: 'quote', post, root: subject, parent: subject };
		this.open = true;
	}

	clearReply() {
		this.replyTarget = undefined;
	}

	clearQuote() {
		this.quoteTarget = undefined;
	}

	openTrilinesEdit(post: PostView) {
		this.trilinesEditTarget = { uri: post.uri, cid: post.cid, post };
		this.replyTarget = undefined;
		this.quoteTarget = undefined;
		this.bskyTarget = undefined;
		this.open = true;
	}

	clearAllTargets() {
		this.replyTarget = undefined;
		this.quoteTarget = undefined;
	}

	hide() {
		this.open = false;
		// 日記の編集はその場限り。次に開いたときは通常の投稿に戻す。
		this.trilinesEditTarget = undefined;
		// Bluesky への返信・引用は下書きに残さない。閉じる前に破棄を確認済み。
		this.bskyTarget = undefined;
	}
}

export const composerHost = new ComposerHost();
