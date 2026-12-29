import { derived, get, writable, type Readable } from 'svelte/store';
import { i18n, m, type Locale } from '$lib/i18n/i18n.svelte';
import { unreadCount } from '$lib/notifications/unread.svelte';
import { unplayedToday } from '$lib/zenkatsu/notice';
import { chronicleUnread } from '$lib/chronicle/notice';
import { cardUndrawn } from '$lib/cards/draw-notice.svelte';
import { adventUnread } from '$lib/advent/notice.svelte';
import { isAdventMenuSeason } from '$lib/advent/advent';
import { hatsunagiUnread, wrappedUnread } from '$lib/seasonal/notice.svelte';
import { isHatsunagiMenuSeason } from '$lib/seasonal/calendar';
import { spaceLive } from '$lib/space/live-notice';
import { homeDigestUnread } from '$lib/home-digest/notice';
import { SSO_APPS } from '$lib/sso/links';
import type { FeatureSwitches, NagiFeatureSwitch } from '$lib/api/types';
import { gateByFeature, withoutPausedFeatures } from '$lib/preferences/feature-switches';

/**
 * ナビ項目に重ねる未読表示。ドットと数値バッジで真実源が違う（既読ウォーターマーク /
 * サーバーの readAt）ので、「0 なら非表示」の件数1本に揃えて見た目だけ style で
 * 切り替える。描画は NavBadge.svelte に集約。
 */
export type NavBadge = {
	/** 0 なら非表示。dot は 1 以上で点灯するだけで数は出さない。 */
	unread: Readable<number>;
	style: 'dot' | 'count' | 'text';
	aria: (count: number) => string;
};
export type NavItem = {
	href: string;
	label: () => string;
	icon: string;
	badge?: NavBadge;
	/** badge とは別の知らせを、アイコンの点で重ねたいとき（カードの未ドロー）。 */
	iconBadge?: NavBadge;
	/** 姉妹アプリ宛。新しいタブで開き、DID ヒントを付ける（UI-10）。 */
	external?: boolean;
	/** 本人が止められる機能の入口。止めているあいだはメニューから外す（UI-28）。 */
	feature?: NagiFeatureSwitch;
	/** この表示言語のときだけ出す（UI-09）。 */
	locale?: Locale;
};
/** PC の左メニューで、項目をまとめて開くポップアップ（UI-09）。 */
export type NavMenu = {
	id: string;
	label: () => string;
	icon: string;
	items: NavItem[];
	/** 中の項目に知らせがあれば点を出す。 */
	notice: Readable<number>;
};
export type NavEntry = NavItem | NavMenu;
export const isNavMenu = (entry: NavEntry): entry is NavMenu => 'items' in entry;
/** 未読バッジの表示テキスト。3桁以上は "99+" に丸める。 */
export const formatUnread = (count: number) => (count > 99 ? '99+' : String(count));
// サインイン済みは TOP（`/`）がフィード。未サインインの TOP はランディングなので、
// フィードの項目は navHref で `/feed` に差し替える。my Nagi は廃止した。
// おるすばんbotたんのまとめがあれば、数字なしの点（UI-30）。止めているあいだは出さない。
const feed: NavItem = {
	href: '/',
	label: m.navFeed,
	icon: 'home',
	badge: {
		unread: gateByFeature('homeDigest', homeDigestUnread),
		style: 'dot',
		aria: () => m.homeDigestUnreadBadgeAria(),
	},
};

/** フィードの置き場所。未サインインの `/` はランディング。 */
export const feedPath = (signedIn: boolean) => (signedIn ? '/' : '/feed');
/** ナビ項目の実際のリンク先。フィードだけがサインイン状態で変わる。 */
export const navHref = (href: string, signedIn: boolean) =>
	href === '/' ? feedPath(signedIn) : href;
const notifications: NavItem = {
	href: '/notifications',
	label: m.navNotifications,
	icon: 'bell',
	badge: {
		unread: unreadCount,
		style: 'count',
		aria: (count) => m.notifUnreadBadgeAria({ count }),
	},
};
const blog: NavItem = { href: '/blog', label: m.navBlog, icon: 'blog' };
const news: NavItem = { href: '/news', label: m.navNews, icon: 'newspaper', locale: 'ja' };
// アクティビティ（日記 / 年表 / 期間中はふりかえり）。URL は通知の ?date= と互換のため /diary のまま。
// 点は年表の更新とふりかえり（SEASON-06）のどちらでも出す。アクティビティ解析を止めているあいだは出さない。
const activityUnread = gateByFeature(
	'activityAnalysis',
	derived([chronicleUnread, wrappedUnread], ([chronicle, wrapped]) =>
		chronicle > 0 || wrapped > 0 ? 1 : 0,
	),
);
const diary: NavItem = {
	href: '/diary',
	label: m.navActivity,
	icon: 'draft',
	feature: 'activityAnalysis',
	badge: {
		unread: activityUnread,
		style: 'dot',
		aria: () =>
			get(wrappedUnread) > 0 ? m.wrappedUnreadBadgeAria() : m.chronicleUnreadBadgeAria(),
	},
};
// 「開催中」の印だけを止められる。Space の項目は残す（UI-28）。
const spaceLiveShown = gateByFeature('spacesBadge', spaceLive);
const space: NavItem = {
	href: `${SSO_APPS.space}/`,
	label: m.navSpace,
	icon: 'mic',
	external: true,
	badge: { unread: spaceLiveShown, style: 'text', aria: () => m.spaceLiveBadge() },
};
// チルなぎ（botたんといっしょにやる独立サービス）。Space と同じく外部リンクで開く。
const chill: NavItem = {
	href: `${SSO_APPS.chill}/`,
	label: m.navChill,
	icon: 'clock',
	external: true,
};
const cards: NavItem = {
	href: '/cards',
	label: m.zenkatsuTitle,
	icon: 'cards',
	badge: { unread: unplayedToday, style: 'text', aria: () => m.zenkatsuNotPlayedBadge() },
	iconBadge: { unread: cardUndrawn, style: 'dot', aria: () => m.cardUndrawnBadgeAria() },
};
const radio: NavItem = {
	href: '/radio',
	label: m.navRadio,
	icon: 'music',
	feature: 'radio',
};
// アドベントカレンダー。12/1〜1/7 だけメニューに出す（ページはいつでも開ける）。
const advent: NavItem = {
	href: '/advent',
	label: m.navAdvent,
	icon: 'gift',
	badge: { unread: adventUnread, style: 'dot', aria: () => m.adventUnreadBadgeAria() },
};
// 初凪。1/1〜1/15 だけメニューに出す（SEASON-08、ページはいつでも開ける）。
const hatsunagi: NavItem = {
	href: '/hatsunagi',
	label: m.navHatsunagi,
	icon: 'omikuji',
	badge: { unread: hatsunagiUnread, style: 'dot', aria: () => m.hatsunagiUnreadBadgeAria() },
};
/** 読み込んだ時点の暦で決める。メニューの出し入れは年数回なので、日をまたいだタブは再読込で追従する。 */
const seasonal: NavItem[] = [
	...(isAdventMenuSeason() ? [advent] : []),
	...(isHatsunagiMenuSeason() ? [hatsunagi] : []),
];
const emoji: NavItem = { href: '/emoji', label: m.emojiSettingsTitle, icon: 'emoji' };
const settings: NavItem = { href: '/settings', label: m.navSettings, icon: 'settings' };

/** 中の項目のどれかに知らせがあれば 1。 */
const anyNotice = (items: NavItem[]) =>
	derived(
		items.flatMap((item) => [item.badge, item.iconBadge]).flatMap((badge) => badge?.unread ?? []),
		(counts) => (counts.some((count) => count > 0) ? 1 : 0),
	);
const desktopMoreItems = [news, space, chill, radio, ...seasonal];
const desktopMore: NavMenu = {
	id: 'more',
	label: m.navMore,
	icon: 'moreHorizontal',
	items: desktopMoreItems,
	notice: anyNotice(desktopMoreItems),
};

/** PC の区切りも含めた表示順（UI-09）。グループを足せば区切り線も自動で増える。 */
export const desktopNavGroups: NavEntry[][] = [
	[feed, notifications],
	[blog, diary, cards, emoji, desktopMore],
	[settings],
];

/** スマホで常に見せる、利用頻度の高い入口。 */
export const mobilePrimaryItems: NavItem[] = [feed, notifications];

/** スマホのボトムシート（UI-09）。 */
export const mobileMenuGroups: NavItem[][] = [
	[blog, diary, cards, emoji, ...desktopMoreItems],
	[settings],
];
export const mobileMenuItems: NavItem[] = mobileMenuGroups.flat();

/** いまの表示言語で出す項目か。i18n.locale を読むので、言語を変えると描き直される。 */
const inLocale = (item: NavItem) => !item.locale || item.locale === i18n.locale;

/** 止めた機能（UI-28）と別の表示言語の項目を外したグループ。空になったグループは区切りごと消す。 */
export const visibleNavGroups = <T extends NavEntry>(
	groups: readonly (readonly T[])[],
	switches: Partial<FeatureSwitches>,
): T[][] =>
	groups
		.map((group) =>
			withoutPausedFeatures(group, switches).filter((entry) =>
				isNavMenu(entry) ? visibleMenuItems(entry, switches).length > 0 : inLocale(entry),
			),
		)
		.filter((group) => group.length > 0);
/** ポップアップの中も同じく外す。中身が無くなったら項目ごと出さない。 */
export const visibleMenuItems = (menu: NavMenu, switches: Partial<FeatureSwitches>) =>
	withoutPausedFeatures(menu.items, switches).filter(inLocale);
/** カード未プレイ・未ドロー・年表更新・ふりかえり・アドカレ・初凪・Space開催中のいずれかで、スマホのメニューに1つの点を出す。 */
export const mobileMenuNotice = derived(
	[unplayedToday, cardUndrawn, activityUnread, adventUnread, hatsunagiUnread, spaceLiveShown],
	(counts) => (counts.some((count) => count > 0) ? 1 : 0),
);
/** `/feed`（未サインインのフィード）と旧フィード URL（`/global` `/affirmation` は互換ルート）もフィード扱い。 */
const FEED_PATHS = ['/feed', '/global', '/affirmation'];
/**
 * フィード（`/`）は完全一致か旧フィード URL のときだけ。前方一致にすると全ページで active になってしまう。
 */
export const isActive = (pathname: string, href: string) => {
	if (!href.startsWith('/')) return false;
	if (href === '/' || href === '/feed')
		return pathname === '/' || FEED_PATHS.some((path) => pathname.startsWith(path));
	return pathname === href || pathname.startsWith(`${href}/`);
};

/**
 * いま開いているページのナビ項目をもう一度押したときの「開き直して」の合図。
 * SvelteKit は同一 URL への遷移を捨てるので、これが無いと最新を取り直す導線が
 * デスクトップに一つも無くなる。X / Instagram / Threads
 * と同じ「アクティブなタブ再タップ＝先頭へ戻って再取得」に揃える。
 * 購読するのは再取得を持っているページだけでよく、それ以外は先頭スクロールだけになる。
 */
export const pageRefresh = writable(0);

/** 中のページを開いているときは、まとめた項目を選択中にする。別の表示言語の項目は数えない。 */
export const isMenuActive = (pathname: string, menu: Pick<NavMenu, 'items'>) =>
	menu.items.some((item) => inLocale(item) && isActive(pathname, item.href));

/** ナビ項目のクリック。アクティブなら遷移を止めて、先頭スクロール＋再取得へ回す。 */
export function handleNavClick(event: MouseEvent, pathname: string, href: string): void {
	// 修飾キー付き（新しいタブで開く等）はブラウザに任せる。
	if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
		return;
	if (!isActive(pathname, href)) return;
	event.preventDefault();
	window.scrollTo({ top: 0, behavior: 'smooth' });
	pageRefresh.update((count) => count + 1);
}
