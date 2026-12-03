/**
 * ワードクラウドの並び。順位の高いものほど中央に来るよう、左右へ交互に積む。
 * ランダムにしないので、本人とシェアした人が同じ形を見る。
 */
export function cloudOrder<T>(ranked: T[]): T[] {
	const out: T[] = [];
	ranked.forEach((item, i) => {
		if (i % 2 === 0) out.push(item);
		else out.unshift(item);
	});
	return out;
}

/** 週の範囲の表示（"7/20〜7/26"）。 */
export function weekRange(start: string, locale: string): string {
	const [y, m, d] = start.split('-').map(Number);
	const end = new Date(Date.UTC(y, m - 1, d + 6));
	const fmt = (month: number, day: number) =>
		locale === 'ja' ? `${month}/${day}` : `${month}/${day}`;
	return `${fmt(m, d)}〜${fmt(end.getUTCMonth() + 1, end.getUTCDate())}`;
}
