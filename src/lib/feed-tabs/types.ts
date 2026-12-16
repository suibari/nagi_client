import type { FeedTab, FeedTabKind, FeedTabSource } from '$lib/api/types';

export type { FeedTab, FeedTabKind, FeedTabSource };

/** タブ数の上限。 */
export const FEED_TABS_LIMIT = 16;
export const FEED_TAB_KINDS: readonly FeedTabKind[] = [
	'list',
	'global',
	'custom',
	'hashtag',
	'search',
	'bsky',
] as const;
export const MAX_TAB_QUERY_LENGTH = 128;
export const MAX_TAB_LABEL_LENGTH = 64;

/**
 * list / custom が今指せる中身。どちらも1つずつしか無いので、追加ダイアログは
 * 種別を選んだ時点でこれを既定として入れる（将来ここが複数になったら選択肢を出す）。
 */
export const DEFAULT_SOURCE: Partial<Record<FeedTabKind, FeedTabSource>> = {
	list: 'home',
	custom: 'recommended',
};

/** 何も設定していない人（未サインインを含む）が見るタブ（FEED-01）。 */
export const DEFAULT_FEED_TABS: FeedTab[] = [
	{ id: 'recommended', kind: 'custom', source: 'recommended' },
	{ id: 'home', kind: 'list', source: 'home' },
	{ id: 'global', kind: 'global' },
];

/**
 * 新しく始めた人に保存するタブ（FEED-01）。DEFAULT_FEED_TABS を並べ替えると、
 * タブを編集したことのない既存の利用者の並びまで変わるので分ける。
 */
export const NEW_USER_FEED_TABS: FeedTab[] = [
	{ id: 'home', kind: 'list', source: 'home' },
	{ id: 'recommended', kind: 'custom', source: 'recommended' },
	{ id: 'global', kind: 'global' },
];

/**
 * 「同じ中身のタブか」の判定キー。id はランダムなので重複判定には使えない
 * （同じタグを2回追加したら別 id の同じタブが並んでしまう）。
 */
export function tabIdentity(tab: FeedTab): string {
	switch (tab.kind) {
		case 'list':
		case 'custom':
			return `${tab.kind}:${tab.source ?? DEFAULT_SOURCE[tab.kind]}`;
		case 'hashtag':
			return `hashtag:${tab.query ?? ''}`;
		case 'search':
			return `search:${(tab.query ?? '').toLowerCase()}`;
		case 'bsky':
			return `bsky:${tab.uri ?? tab.source ?? ''}`;
		default:
			return tab.kind;
	}
}

/**
 * 組み込みタブの固定 id。`/feed?tab=global` を端末間で安定させたいので、
 * ランダム採番せずこの表から採る。ここに無いタブ（hashtag / search）は newTabId。
 */
const BUILTIN_IDS: Record<string, string> = {
	'list:home': 'home',
	global: 'global',
	'custom:recommended': 'recommended',
};
export const builtinTabId = (tab: FeedTab): string | undefined => BUILTIN_IDS[tabIdentity(tab)];

/**
 * ?tab= の id からタブを引く。全肯定タブはおすすめに置き換えたので、旧リンクの
 * `?tab=affirmation` と組み込み id の `recommended` は、id が違っていてもおすすめタブへ寄せる
 * （以前に保存した全肯定タブは id が affirmation のまま残っている）。
 */
export function findFeedTab(tabs: FeedTab[], id: string | null | undefined): FeedTab | undefined {
	if (!id) return undefined;
	const exact = tabs.find((tab) => tab.id === id);
	if (exact || (id !== 'affirmation' && id !== 'recommended')) return exact;
	return tabs.find((tab) => tab.kind === 'custom');
}

/**
 * hashtag / search / bsky タブの id。衝突しても normalize が採番し直すので短くてよい。
 * プリレンダ（Node）でも通るよう crypto が無ければ Math.random に落ちる。
 */
export function newTabId(prefix: 'tag' | 'q' | 'bsky'): string {
	const bytes = new Uint8Array(4);
	if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
	else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
	return `${prefix}_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}
