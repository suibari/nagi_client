/** ふりかえりの公開URL（SEASON-07）。シェアしている間だけ本人以外にも開ける。 */
export const wrappedShareUrl = (
	origin: string,
	did: string,
	year: number,
	locale: 'ja' | 'en' = 'ja',
) => `${origin}/wrapped/${encodeURIComponent(did)}/${year}${locale === 'en' ? '?lang=en' : ''}`;

/** "2026-07-19" → 表示用の日付。 */
export function formatWrappedDate(date: string, locale: string): string {
	const [year, month, day] = date.split('-').map(Number);
	return locale === 'ja'
		? `${year}年${month}月${day}日`
		: new Date(Date.UTC(year, month - 1, day)).toLocaleDateString('en-US', {
				year: 'numeric',
				month: 'short',
				day: 'numeric',
				timeZone: 'UTC',
			});
}
