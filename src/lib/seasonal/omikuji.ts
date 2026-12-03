import { i18n } from '$lib/i18n/i18n.svelte';

/** おみくじの公開URL（SEASON-12）。1人1年1枚なので DID と年で決まる。 */
export const omikujiShareUrl = (origin: string, did: string, year: number) =>
	`${origin}/hatsunagi/${encodeURIComponent(did)}${year ? `?year=${year}` : ''}`;

/** 結ばれたおみくじのタイトルは日本語のまま（元ネタの言葉遊びを訳さない）。 */
export const omikujiLocale = () => (i18n.locale === 'ja' ? 'ja' : 'en');

const KANJI = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 1〜99 を漢数字にする（十・二十…）。 */
export function toKanjiNumber(n: number): string {
	if (n < 10) return KANJI[n];
	const tens = Math.floor(n / 10);
	const ones = n % 10;
	return `${tens === 1 ? '' : KANJI[tens]}十${ones ? KANJI[ones] : ''}`;
}

/** 紙と棒に書く番号。タイトルから決まる飾りで、同じタイトルなら同じ番号になる。 */
export function omikujiNumber(title: string): number {
	let hash = 0;
	for (const char of title) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
	return (hash % 99) + 1;
}
