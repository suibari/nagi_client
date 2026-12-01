import { describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';

const isAdventMenuSeason = vi.hoisted(() => vi.fn(() => true));

vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/advent/advent', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/advent/advent')>()),
	isAdventMenuSeason,
}));

const nav = await import('./nav');
const { adventUnread } = await import('$lib/advent/notice.svelte');
const { m } = await import('$lib/i18n/i18n.svelte');

const hrefs = (entries: import('./nav').NavEntry[]) =>
	entries.map((entry) => (nav.isNavMenu(entry) ? `menu:${entry.id}` : entry.href));

describe('PC の左メニュー（UI-09）', () => {
	it('グループの並びと「もっと見る」の中身', () => {
		expect(nav.desktopNavGroups.map(hrefs)).toEqual([
			['/', '/notifications'],
			['/blog', '/news', 'https://nagi-space.suibari.com/'],
			['/diary', '/cards', '/emoji', 'menu:more'],
			['/settings'],
		]);
		const more = nav.desktopNavGroups[2]!.find(nav.isNavMenu)!;
		expect(hrefs(more.items)).toEqual(['/radio', '/advent']);
	});

	it('中のページを開いていると「もっと見る」を選択中にする', () => {
		const more = nav.desktopNavGroups[2]!.find(nav.isNavMenu)!;
		expect(nav.isMenuActive('/radio', more)).toBe(true);
		expect(nav.isMenuActive('/advent', more)).toBe(true);
		expect(nav.isMenuActive('/cards', more)).toBe(false);
	});

	it('アドカレが未読なら「もっと見る」に点を出す', () => {
		const more = nav.desktopNavGroups[2]!.find(nav.isNavMenu)!;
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
	it('「もっと見る」でまとめず、ラジオとアドカレも並べる', () => {
		expect(nav.mobileMenuGroups.map(hrefs)).toEqual([
			['/blog', '/news', 'https://nagi-space.suibari.com/'],
			['/diary', '/cards', '/emoji', '/radio', '/advent'],
			['/settings'],
		]);
	});
});

it('アドカレの表示期間外も両方のメニューにラジオを表示する（UI-09）', async () => {
	vi.resetModules();
	isAdventMenuSeason.mockReturnValueOnce(false);
	const { desktopNavGroups, mobileMenuGroups } = await import('./nav');
	const more = desktopNavGroups[2]!.find(nav.isNavMenu)!;
	expect(hrefs(more.items)).toEqual(['/radio']);
	expect(hrefs(mobileMenuGroups[1]!)).toEqual(['/diary', '/cards', '/emoji', '/radio']);
});

describe('Space（UI-10）', () => {
	it('外部リンクとして扱い、選択中にはしない', () => {
		const space = nav.mobileMenuItems.find((item) => item.external)!;
		expect(space.label()).toBe('Space');
		expect(nav.isActive('/', space.href)).toBe(false);
		expect(nav.navHref(space.href, true)).toBe(space.href);
	});
});
