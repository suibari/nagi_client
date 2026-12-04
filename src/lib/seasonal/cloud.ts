/** 週の範囲の表示（"7/20〜7/26"）。 */
export function weekRange(start: string, locale: string): string {
	const [y, m, d] = start.split('-').map(Number);
	const end = new Date(Date.UTC(y, m - 1, d + 6));
	const fmt = (month: number, day: number) =>
		locale === 'ja' ? `${month}/${day}` : `${month}/${day}`;
	return `${fmt(m, d)}〜${fmt(end.getUTCMonth() + 1, end.getUTCDate())}`;
}
