import { get, writable } from 'svelte/store';
import { getAdventCalendar, getPreferences, putPreferences } from '$lib/api/appview';
import type { AdventCalendarView, AdventReadState } from '$lib/api/types';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { adventYear, isAdventMenuSeason } from './advent';

export const adventUnread = writable(0);
/** 最後に取れたカレンダー。ページを開いたときの初回描画に使う。 */
export const adventCalendar = writable<AdventCalendarView | undefined>(undefined);
export const adventReadState = writable<AdventReadState | undefined>(undefined);

let viewer: OAuthSession | null = null;
let sessionVersion = 0;
let readStateLoaded = false;
let request = 0;

function update() {
	const calendar = get(adventCalendar);
	const read = get(adventReadState);
	const lastSeen = read && read.year === calendar?.year ? read.lastSeenDay : 0;
	adventUnread.set(viewer && readStateLoaded && calendar && calendar.openedDay > lastSeen ? 1 : 0);
}

export async function loadAdventCalendar(): Promise<AdventCalendarView> {
	const calendar = await getAdventCalendar(adventYear());
	adventCalendar.set(calendar);
	update();
	return calendar;
}

// undefined はセッション変更で破棄した結果、null は正常応答で既読情報がなかった結果。
export async function fetchAdventReadState(
	current: OAuthSession,
): Promise<AdventReadState | null | undefined> {
	if (get(session) !== current) return undefined;
	const version = sessionVersion;
	const preferences = await getPreferences();
	if (version !== sessionVersion || get(session) !== current) return undefined;
	adventReadState.set(preferences.adventRead);
	readStateLoaded = true;
	update();
	return preferences.adventRead ?? null;
}

function applyLocal(year: number, change: { lastSeenDay?: number; openedDay?: number }) {
	const current = get(adventReadState);
	const base = current?.year === year ? current : { year, lastSeenDay: 0, openedDays: [] };
	adventReadState.set({
		year,
		lastSeenDay: Math.max(base.lastSeenDay, change.lastSeenDay ?? 0),
		openedDays:
			change.openedDay && !base.openedDays.includes(change.openedDay)
				? [...base.openedDays, change.openedDay].sort((a, b) => a - b)
				: base.openedDays,
	});
	update();
}

async function save(year: number, change: { lastSeenDay?: number; openedDay?: number }) {
	const current = get(session);
	if (!current) return;
	const version = sessionVersion;
	applyLocal(year, change);
	if (version !== sessionVersion || get(session) !== current) return;
	try {
		const saved = await putPreferences({ adventRead: { year, ...change } });
		if (version !== sessionVersion || get(session) !== current) return;
		if (saved.adventRead) adventReadState.set(saved.adventRead);
		update();
	} catch (cause) {
		// 端末内では既読にしたまま。次に開いたときにもう一度送る。
		console.error('Failed to save advent read state:', cause);
	}
}

/** カレンダーを画面に出した。開いている最新の日まで既読にする。 */
export function markAdventSeen(year: number, day: number) {
	const read = get(adventReadState);
	if (day < 1 || (read?.year === year && read.lastSeenDay >= day)) return;
	void save(year, { lastSeenDay: day });
}

/** 自分のカードの開封演出を見終えた。 */
export function markAdventOpened(year: number, day: number) {
	void save(year, { openedDay: day });
}

export function startAdventNotice(): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastRefresh = 0;
	async function refresh() {
		lastRefresh = Date.now();
		if (timer) clearTimeout(timer);
		timer = undefined;
		const version = ++request;
		// メニューに出していない時期は、バッジのための取得もしない。
		if (!isAdventMenuSeason()) return;
		const current = viewer;
		try {
			const calendar = await loadAdventCalendar();
			if (version !== request) return;
			if (current) await fetchAdventReadState(current);
			if (version !== request) return;
			// 次の日が開いたら（0:00）取り直す。日をまたいで開きっぱなしのタブ向け。
			if (calendar.nextOpenAt) {
				const wait = Date.parse(calendar.nextOpenAt) - Date.now() + 5_000;
				if (wait > 0 && wait < 24 * 60 * 60_000) timer = setTimeout(() => void refresh(), wait);
			}
		} catch {
			// 取れないときはバッジを付けない（未読と断定しない）。
		}
	}
	const unsubscribe = session.subscribe((value) => {
		if (viewer === value) return;
		viewer = value;
		sessionVersion++;
		readStateLoaded = false;
		adventReadState.set(undefined);
		update();
		void refresh();
	});
	// タブに戻るたびに取り直すと多すぎる。カードは1日1枚なので5分あければ足りる。
	const onVisible = () => {
		if (!document.hidden && Date.now() - lastRefresh > 5 * 60_000) void refresh();
	};
	document.addEventListener('visibilitychange', onVisible);
	return () => {
		unsubscribe();
		if (timer) clearTimeout(timer);
		viewer = null;
		sessionVersion++;
		readStateLoaded = false;
		request++;
		adventReadState.set(undefined);
		adventUnread.set(0);
		document.removeEventListener('visibilitychange', onVisible);
	};
}
