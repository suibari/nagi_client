import { get, writable } from 'svelte/store';
import { getPreferences, putPreferences } from '$lib/api/appview';
import type { PreferencesView, SeasonalEvent, SeasonalSeen } from '$lib/api/types';
import { session } from '$lib/oauth/session.svelte';
import { isHatsunagiMenuSeason, isWrappedTabSeason, omikujiYear, wrappedYear } from './calendar';

/** ふりかえりの未読（SEASON-06）。結果ができていて、まだ開いていないときだけ 1。 */
export const wrappedUnread = writable(0);
/** 初凪の未読（SEASON-08）。開催中で、まだページを開いていないときだけ 1。 */
export const hatsunagiUnread = writable(0);

let viewer: string | undefined;
let seen: SeasonalSeen[] = [];
let readyYear: number | undefined;
let loaded = false;
let request = 0;

const hasSeen = (event: SeasonalEvent, year: number) =>
	seen.some((item) => item.event === event && item.year === year);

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
	seen = preferences.seasonalSeen ?? [];
	readyYear = preferences.wrappedReadyYear;
	loaded = true;
	update();
}

/** 見た。端末内ではすぐ既読にし、保存に失敗しても次に開いたときにもう一度送る。 */
export async function markSeasonalSeen(event: SeasonalEvent, year: number) {
	const did = get(session)?.did;
	if (!did || hasSeen(event, year)) return;
	seen = [...seen, { event, year }];
	update();
	try {
		const saved = await putPreferences({ seasonalSeen: [{ event, year }] });
		if (get(session)?.did === did) apply(saved);
	} catch (cause) {
		console.error('Failed to save seasonal read state:', cause);
	}
}

export function startSeasonalNotice(): () => void {
	let lastRefresh = 0;
	async function refresh() {
		lastRefresh = Date.now();
		// どちらの期間でもなければ、点のための取得もしない。
		if (!isWrappedTabSeason() && !isHatsunagiMenuSeason()) return update();
		const did = viewer;
		if (!did) return update();
		const version = ++request;
		try {
			const preferences = await getPreferences();
			if (version !== request || get(session)?.did !== did) return;
			apply(preferences);
		} catch {
			// 取れないときは点を付けない。
		}
	}
	const unsubscribe = session.subscribe((value) => {
		if (viewer === value?.did) return;
		viewer = value?.did;
		loaded = false;
		seen = [];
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
		viewer = undefined;
		loaded = false;
		request++;
		wrappedUnread.set(0);
		hatsunagiUnread.set(0);
		document.removeEventListener('visibilitychange', onVisible);
	};
}
