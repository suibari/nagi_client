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

const hrefs = (groups: NavEntry[][]) =>
	groups.map((group) => group.map((entry) => (isNavMenu(entry) ? entry.id : entry.href)));

// UI-27。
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
		expect(desktop[2]).toEqual(['/cards', '/emoji', 'more']);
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
