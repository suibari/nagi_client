import { afterEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

const isAdventMenuSeason = vi.hoisted(() => vi.fn(() => true));

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/advent/advent', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/advent/advent')>()),
	isAdventMenuSeason,
}));

const nav = await import('./nav');
const { adventUnread } = await import('$lib/advent/notice.svelte');
const { m, setLocalePreference } = await import('$lib/i18n/i18n.svelte');

const hrefs = (entries: import('./nav').NavEntry[]) =>
	entries.map((entry) => (nav.isNavMenu(entry) ? `menu:${entry.id}` : entry.href));

describe('PC の左メニュー（UI-09）', () => {
	it('グループの並びと「もっと見る」の中身', () => {
		expect(nav.desktopNavGroups.map(hrefs)).toEqual([
			['/', '/notifications'],
			['/blog', '/diary', '/cards', '/emoji', 'menu:more'],
			['/settings'],
		]);
		const more = nav.desktopNavGroups[1]!.find(nav.isNavMenu)!;
		expect(hrefs(more.items)).toEqual([
			'/news',
			'https://nagi-space.suibari.com/',
			'https://nagi-chill.suibari.com/',
			'/radio',
			'/advent',
		]);
	});

	it('中のページを開いていると「もっと見る」を選択中にする', () => {
		const more = nav.desktopNavGroups[1]!.find(nav.isNavMenu)!;
		expect(nav.isMenuActive('/radio', more)).toBe(true);
		expect(nav.isMenuActive('/advent', more)).toBe(true);
		expect(nav.isMenuActive('/cards', more)).toBe(false);
	});

	it('アドカレが未読なら「もっと見る」に点を出す', () => {
		const more = nav.desktopNavGroups[1]!.find(nav.isNavMenu)!;
		adventUnread.set(0);
		expect(get(more.notice)).toBe(0);
		adventUnread.set(1);
		expect(get(more.notice)).toBe(1);
		adventUnread.set(0);
	});

	it('カードの表示名はページと同じ「ゼンカツ！」', () => {
		const cards = nav.mobileMenuItems.find((item) => item.href === '/cards')!;
		expect(cards.label()).toBe(m.zenkatsuTitle());
		expect(['ゼンカツ！', 'Zenkatsu!']).toContain(cards.label());
	});
});

describe('スマホのボトムシート', () => {
	it('「もっと見る」でまとめず、中の項目もブログなどと同じグループに並べる', () => {
		expect(nav.mobileMenuGroups.map(hrefs)).toEqual([
			[
				'/blog',
				'/diary',
				'/cards',
				'/emoji',
				'/news',
				'https://nagi-space.suibari.com/',
				'https://nagi-chill.suibari.com/',
				'/radio',
				'/advent',
			],
			['/settings'],
		]);
	});
});

it('アドカレの表示期間外も両方のメニューにラジオを表示する（UI-09）', async () => {
	vi.resetModules();
	isAdventMenuSeason.mockReturnValueOnce(false);
	const { desktopNavGroups, mobileMenuGroups } = await import('./nav');
	const more = desktopNavGroups[1]!.find(nav.isNavMenu)!;
	expect(hrefs(more.items)).toEqual(['/news', 'https://nagi-space.suibari.com/', 'https://nagi-chill.suibari.com/', '/radio']);
	expect(hrefs(mobileMenuGroups[0]!)).toEqual([
		'/blog',
		'/diary',
		'/cards',
		'/emoji',
		'/news',
		'https://nagi-space.suibari.com/',
		'https://nagi-chill.suibari.com/',
		'/radio',
	]);
});

describe('ニュースの入口は表示言語で変える（UI-09）', () => {
	afterEach(() => setLocalePreference('ja'));
	const more = nav.desktopNavGroups[1]!.find(nav.isNavMenu)!;
	const mobile = () => nav.visibleNavGroups(nav.mobileMenuGroups, {}).map(hrefs);

	it('日本語では「もっと見る」の先頭に出し、開いていれば選択中にする', () => {
		setLocalePreference('ja');
		expect(hrefs(nav.visibleMenuItems(more, {}))).toEqual([
			'/news',
			'https://nagi-space.suibari.com/',
			'https://nagi-chill.suibari.com/',
			'/radio',
			'/advent',
		]);
		expect(mobile()[0]).toEqual([
			'/blog',
			'/diary',
			'/cards',
			'/emoji',
			'/news',
			'https://nagi-space.suibari.com/',
			'https://nagi-chill.suibari.com/',
			'/radio',
			'/advent',
		]);
		expect(nav.isMenuActive('/news/abc', more)).toBe(true);
	});

	it('英語ではPCにもスマホにも出さず、/news を開いても選択中にしない', () => {
		setLocalePreference('en');
		expect(nav.visibleNavGroups(nav.desktopNavGroups, {}).map(hrefs).flat()).not.toContain('/news');
		expect(hrefs(nav.visibleMenuItems(more, {}))).toEqual([
			'https://nagi-space.suibari.com/',
			'https://nagi-chill.suibari.com/',
			'/radio',
			'/advent',
		]);
		expect(mobile()[0]).toEqual([
			'/blog',
			'/diary',
			'/cards',
			'/emoji',
			'https://nagi-space.suibari.com/',
			'https://nagi-chill.suibari.com/',
			'/radio',
			'/advent',
		]);
		expect(nav.isMenuActive('/news', more)).toBe(false);
		expect(nav.isMenuActive('/news', { items: nav.mobileMenuItems })).toBe(false);
		expect(nav.isMenuActive('/radio', more)).toBe(true);
	});

	it('英語で中身がニュースだけになったら「もっと見る」ごと消す', () => {
		const newsOnly = { ...more, items: more.items.filter((item) => item.href === '/news') };
		expect(nav.visibleNavGroups([[newsOnly]], {})).toHaveLength(1);
		setLocalePreference('en');
		expect(nav.visibleNavGroups([[newsOnly]], {})).toEqual([]);
	});
});

describe('Space（UI-10）', () => {
	it('外部リンクとして扱い、選択中にはしない', () => {
		const space = nav.mobileMenuItems.find((item) => item.external)!;
		expect(space.label()).toBe('Space');
		expect(nav.isActive('/', space.href)).toBe(false);
		expect(nav.navHref(space.href, true)).toBe(space.href);
	});
});
