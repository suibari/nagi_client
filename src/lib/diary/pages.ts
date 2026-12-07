import {
	buildDiaryGraphForMonth,
	currentMonth,
	monthOf,
	shiftMonth,
	type DiaryGraph,
} from './calendar';

export type PageDirection = -1 | 1;

/** 日記のある日付から、date の直前（-1）または直後（1）の日付を返す。date 自体に日記がなくてもよい。 */
export function adjacentDiaryDate(
	dates: Iterable<string>,
	date: string,
	direction: PageDirection,
): string | undefined {
	let found: string | undefined;
	for (const candidate of dates) {
		if (direction < 0) {
			if (candidate < date && (!found || candidate > found)) found = candidate;
		} else if (candidate > date && (!found || candidate < found)) found = candidate;
	}
	return found;
}

/**
 * 読み込み済みの1年の範囲の外を取得させるために移る表示月（DIARY-08）。
 * 表示月から取得範囲を決める buildDiaryGraphForMonth と組で使う。
 * 範囲の外へ出られない（今日を含む範囲より新しい側）なら undefined。
 */
export function monthOutsideGraph(
	graph: DiaryGraph,
	direction: PageDirection,
	today = new Date(),
): string | undefined {
	if (direction < 0) {
		const month = monthOf(graph.from);
		// 範囲の左端が月の途中なら、その月を表示すると月末までの別の1年になり、左端の前日も含む。
		return `${month}-01` < graph.from ? month : shiftMonth(month, -1);
	}
	const month = monthOf(graph.to);
	const now = currentMonth(today);
	if (shiftMonth(month, 1) > now) return undefined;
	// 空白の期間を少ない取得で越えるため、今の右端と重なる範囲のうちいちばん先の月を選ぶ。
	// 今日に近い月は今日を含む範囲にまとめられるので、重なるかは範囲を作って確かめる。
	for (let delta = 11; delta >= 1; delta--) {
		const next = shiftMonth(month, delta);
		if (next > now) continue;
		const range = buildDiaryGraphForMonth(next, today);
		if (range.from <= graph.to && range.to > graph.to) return next;
	}
	return shiftMonth(month, 1);
}
