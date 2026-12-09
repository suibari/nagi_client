import { dateLocale, m, stableDayKey } from '$lib/i18n/i18n.svelte';
import type { NewsCategoryId } from './categories';

/** JST 暦日のキー（YYYY-MM-DD）。ニュースの1日の区切り（NEWS-01）。 */
export const newsDayKey = (iso?: string): string | undefined => stableDayKey(iso);

/** ニュースの日時。botたんの投稿日を優先する（order.ts と同じ）。 */
export const newsDayOf = (news: { createdAt?: string; indexedAt: string }) =>
	newsDayKey(news.createdAt || news.indexedAt);

export const todayNewsDay = (now = new Date()): string => newsDayKey(now.toISOString())!;

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** 実在する YYYY-MM-DD か。2月30日のような値は弾く。 */
export function isNewsDay(value: string): boolean {
	const match = DAY_PATTERN.exec(value);
	if (!match) return false;
	const [, y, mo, d] = match.map(Number);
	const date = new Date(Date.UTC(y, mo - 1, d));
	return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

/** 暦日キーを days 日ずらす。タイムゾーンに依存しないよう UTC の日付として計算する。 */
export function shiftNewsDay(day: string, days: number): string {
	const [y, mo, d] = day.split('-').map(Number);
	const date = new Date(Date.UTC(y, mo - 1, d + days));
	return date.toISOString().slice(0, 10);
}

/** 日付別ページ（NEWS-09）の URL。「すべて」はクエリを付けない。 */
export function newsDayPath(day: string, category?: NewsCategoryId): string {
	const query = category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : '';
	return `/news/day/${day}${query}`;
}

/** 暦日キーの正午(JST)。曜日や表示用の整形をタイムゾーンでずらさないための基準時刻。 */
const noonOf = (day: string) => new Date(`${day}T12:00:00+09:00`);

/** 「12月9日(水)」。年が今年(JST)と違うときだけ年を足す。 */
export function newsDayLabel(day: string, today = todayNewsDay()): string {
	const date = noonOf(day);
	const locale = dateLocale();
	const sameYear = day.slice(0, 4) === today.slice(0, 4);
	return m.dateWithWeekday({
		date: date.toLocaleDateString(locale, {
			timeZone: 'Asia/Tokyo',
			...(sameYear ? {} : { year: 'numeric' }),
			month: 'short',
			day: 'numeric',
		}),
		weekday: date.toLocaleDateString(locale, { timeZone: 'Asia/Tokyo', weekday: 'short' }),
	});
}

/** 一覧の日付見出し。今日・昨日は JST の暦日で判定する。 */
export function newsDayHeading(day: string, today = todayNewsDay()): string {
	if (day === today) return m.dateToday();
	if (day === shiftNewsDay(today, -1)) return m.dateYesterday();
	return newsDayLabel(day, today);
}
