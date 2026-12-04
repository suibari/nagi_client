/**
 * ふりかえり（SEASON-04〜07）と初凪（SEASON-08〜12）の暦。日付の区切りは JST 0:00。
 * AppView 側の shared-configs/seasonalEvents.ts と同じ境界を持つ。
 */

const JST_OFFSET_MS = 9 * 60 * 60_000;

function jst(now: number) {
	const date = new Date(now + JST_OFFSET_MS);
	return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

const jstMidnight = (year: number, month: number, day: number) =>
	Date.UTC(year, month - 1, day) - JST_OFFSET_MS;

/** いま見るべきふりかえりの年。1月のうちは前年。 */
export function wrappedYear(now = Date.now()): number {
	const { year, month } = jst(now);
	return month === 1 ? year - 1 : year;
}

/** アクティビティに「ふりかえり」タブを出す期間（12/26 0:00〜1/31 24:00 JST）。 */
export function isWrappedTabSeason(now = Date.now()): boolean {
	const year = wrappedYear(now);
	return now >= jstMidnight(year, 12, 26) && now < jstMidnight(year + 1, 2, 1);
}

/** 初凪の年（JST の暦年）。 */
export function omikujiYear(now = Date.now()): number {
	return jst(now).year;
}

/** メニューに「初凪」を出す期間（1/1〜1/15 JST）。 */
export function isHatsunagiMenuSeason(now = Date.now()): boolean {
	const { month, day } = jst(now);
	return month === 1 && day <= 15;
}
