import { get, writable } from 'svelte/store';
import { appviewPutPreferences } from '$lib/api/appview';
import type { PreferencesView, SeasonalEvent, SeasonalSeen } from '$lib/api/types';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { getSharedPreferences } from '$lib/preferences/shared-read';
import { isHatsunagiMenuSeason, isWrappedTabSeason, omikujiYear, wrappedYear } from './calendar';

/** ふりかえりの未読（SEASON-06）。結果ができていて、まだ開いていないときだけ 1。 */
export const wrappedUnread = writable(0);
/** 初凪の未読（SEASON-08）。開催中で、まだページを開いていないときだけ 1。 */
export const hatsunagiUnread = writable(0);

let viewer: OAuthSession | null = null;
let seen: SeasonalSeen[] = [];
let pending: SeasonalSeen[] = [];
let readyYear: number | undefined;
let loaded = false;
let request = 0;

const hasSeen = (event: SeasonalEvent, year: number) =>
	[...seen, ...pending].some((item) => item.event === event && item.year === year);

function update() {
	// 本人の既読を読めるまでは点を出さない（未読と決めつけない）。
	const ready = Boolean(viewer && loaded);
	const wYear = wrappedYear();
	wrappedUnread.set(
		ready && isWrappedTabSeason() && readyYear === wYear && !hasSeen('wrapped', wYear) ? 1 : 0,
	);
	const hYear = omikujiYear();
	hatsunagiUnread.set(ready && isHatsunagiMenuSeason() && !hasSeen('hatsunagi', hYear) ? 1 : 0);
}

function apply(preferences: PreferencesView) {
	seen = [
		...seen,
		...(preferences.seasonalSeen ?? []).filter(
			(entry) => !seen.some((item) => item.event === entry.event && item.year === entry.year),
		),
	];
	readyYear = preferences.wrappedReadyYear;
	loaded = true;
	update();
}

export async function markSeasonalSeen(event: SeasonalEvent, year: number) {
	const current = get(session);
	if (!current || viewer !== current || hasSeen(event, year)) return;
	const entry = { event, year };
	pending.push(entry);
	update();
	try {
		const saved = await appviewPutPreferences({ seasonalSeen: [entry] }, current);
		if (viewer === current && get(session) === current) apply(saved);
	} catch (cause) {
		console.error('Failed to save seasonal read state:', cause);
		// 保存に失敗しても、同じセッションのあいだは既読のままにする（次に開いたときに送り直す）。
		if (
			viewer === current &&
			get(session) === current &&
			!seen.some((item) => item.event === event && item.year === year)
		)
			seen = [...seen, entry];
	} finally {
		if (viewer === current && get(session) === current) {
			pending = pending.filter((item) => item !== entry);
			update();
		}
	}
}

export function startSeasonalNotice(): () => void {
	let lastRefresh = 0;
	async function refresh() {
		lastRefresh = Date.now();
		// どちらの期間でもなければ、点のための取得もしない。
		if (!isWrappedTabSeason() && !isHatsunagiMenuSeason()) return update();
		const current = viewer;
		if (!current) return update();
		const version = ++request;
		try {
			const preferences = await getSharedPreferences(current);
			if (version !== request || get(session) !== current) return;
			apply(preferences);
		} catch {
			// 取れないときは点を付けない。
		}
	}
	const unsubscribe = session.subscribe((value) => {
		if (viewer === value) return;
		viewer = value;
		loaded = false;
		seen = [];
		pending = [];
		readyYear = undefined;
		update();
		void refresh();
	});
	// 結果は 12/26 のうちに順にできあがるので、タブに戻ったら間をあけて取り直す。
	const onVisible = () => {
		if (!document.hidden && Date.now() - lastRefresh > 10 * 60_000) void refresh();
	};
	document.addEventListener('visibilitychange', onVisible);
	return () => {
		unsubscribe();
		viewer = null;
		loaded = false;
		request++;
		wrappedUnread.set(0);
		hatsunagiUnread.set(0);
		document.removeEventListener('visibilitychange', onVisible);
	};
}
