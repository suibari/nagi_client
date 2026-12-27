import { get } from 'svelte/store';
import { afterEach, describe, expect, it } from 'vitest';
import {
	desktopNavGroups,
	isNavMenu,
	mobileMenuGroups,
	visibleMenuItems,
	visibleNavGroups,
	type NavEntry,
} from './nav';
import { chronicleUnread } from '$lib/chronicle/notice';
import { mobileMenuNotice } from './nav';
import { adoptFeatureSwitches, resetFeatureSwitches } from '$lib/preferences/feature-switches';
import { spaceLive } from '$lib/space/live-notice';

const hrefs = (groups: NavEntry[][]) =>
	groups.map((group) => group.map((entry) => (isNavMenu(entry) ? entry.id : entry.href)));

// UI-28。
describe('menu of paused features', () => {
	afterEach(() => {
		resetFeatureSwitches();
		chronicleUnread.set(0);
	});

	it('keeps Activity while the switch is unknown or on', () => {
		expect(hrefs(visibleNavGroups(desktopNavGroups, {})).flat()).toContain('/diary');
		expect(hrefs(visibleNavGroups(mobileMenuGroups, { activityAnalysis: true })).flat()).toContain(
			'/diary',
		);
	});

	it('removes Activity from the desktop and mobile menus while paused', () => {
		const paused = { activityAnalysis: false };
		const desktop = hrefs(visibleNavGroups(desktopNavGroups, paused));
		expect(desktop.flat()).not.toContain('/diary');
		expect(desktop[1]).toEqual(['/blog', '/cards', '/emoji', 'more']);
		expect(hrefs(visibleNavGroups(mobileMenuGroups, paused)).flat()).not.toContain('/diary');
		const more = desktopNavGroups.flat().find(isNavMenu)!;
		expect(visibleMenuItems(more, paused)).toEqual(more.items);
	});

	it('does not light the mobile menu for a timeline update while paused', () => {
		chronicleUnread.set(1);
		expect(get(mobileMenuNotice)).toBe(1);
		adoptFeatureSwitches({ featureSwitches: { activityAnalysis: false } });
		expect(get(mobileMenuNotice)).toBe(0);
	});
});

// UI-28・RADIO-05・PROFILE-23（botたんの自動機能）。
describe('menu of paused bot automation', () => {
	afterEach(() => {
		resetFeatureSwitches();
		spaceLive.set(0);
	});

	it('removes Radio from the desktop "More" and the mobile menu while it is off', () => {
		const off = { radio: false };
		const more = desktopNavGroups.flat().find(isNavMenu)!;
		expect(visibleMenuItems(more, off).map((item) => item.href)).not.toContain('/radio');
		expect(hrefs(visibleNavGroups(mobileMenuGroups, off)).flat()).not.toContain('/radio');
		expect(hrefs(visibleNavGroups(mobileMenuGroups, {})).flat()).toContain('/radio');
	});

	it('drops "More" itself when nothing is left in it', () => {
		const more = desktopNavGroups.flat().find(isNavMenu)!;
		const allOff = { radio: false };
		const group = visibleNavGroups([[more]], allOff);
		if (visibleMenuItems(more, allOff).length === 0) expect(group).toEqual([]);
		else expect(hrefs(group)).toEqual([['more']]);
	});

	it('keeps Space but hides only its live label while the label is off', () => {
		spaceLive.set(1);
		const space = mobileMenuGroups.flat().find((item) => item.icon === 'mic')!;
		expect(get(space.badge!.unread)).toBe(1);
		expect(get(mobileMenuNotice)).toBe(1);
		const more = desktopNavGroups.flat().find(isNavMenu)!;
		expect(more.items).toContain(space);
		expect(get(more.notice)).toBe(1);
		adoptFeatureSwitches({ featureSwitches: { spacesBadge: false } });
		expect(hrefs(visibleNavGroups(mobileMenuGroups, { spacesBadge: false })).flat()).toContain(
			space.href,
		);
		expect(get(space.badge!.unread)).toBe(0);
		expect(get(more.notice)).toBe(0);
		expect(get(mobileMenuNotice)).toBe(0);
	});
});
