/** おみくじの番号（画面と共有画像で共有する）。タイトルから決まる飾りで、内容には影響しない。 */

const KANJI = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 1〜99 を漢数字にする（十・二十…）。 */
export function toKanjiNumber(n: number): string {
	if (n < 10) return KANJI[n];
	const tens = Math.floor(n / 10);
	const ones = n % 10;
	return `${tens === 1 ? '' : KANJI[tens]}十${ones ? KANJI[ones] : ''}`;
}

/** 同じタイトルなら同じ番号（1〜99）になる。 */
export function omikujiNumber(title: string): number {
	let hash = 0;
	for (const char of title) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
	return (hash % 99) + 1;
}
