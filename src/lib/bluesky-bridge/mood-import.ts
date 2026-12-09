import type { BlueskyMoodImportState, BlueskyMoodImportView } from '$lib/api/types';

/** 取得待ち・採点中。止める（cancel）操作を出し、状態を読み直し続ける。 */
export const isImportActive = (state: BlueskyMoodImportState | undefined) =>
	state === 'queued' || state === 'scoring';

/** 開始し直せる状態（完了は先に削除が要る、API-22）。 */
const STARTABLE: readonly BlueskyMoodImportState[] = ['none', 'insufficient', 'failed', 'canceled'];

/** 再開できる時刻がまだ先なら、その時刻を返す（前回の開始から6時間）。 */
export function importRetryAfter(
	view: Pick<BlueskyMoodImportView, 'retryAfter'> | undefined,
	now = new Date(),
): Date | undefined {
	if (!view?.retryAfter) return undefined;
	const at = new Date(view.retryAfter);
	return Number.isNaN(at.getTime()) || at <= now ? undefined : at;
}

/** いま開始を押せるか。 */
export function canStartImport(
	view: Pick<BlueskyMoodImportView, 'state' | 'retryAfter'> | undefined,
	now = new Date(),
): boolean {
	return Boolean(view && STARTABLE.includes(view.state) && !importRetryAfter(view, now));
}

/** 端末の暦で "YYYY-MM-DD" にする（対象期間の表示用）。 */
export function localDateKey(iso: string | undefined): string | undefined {
	if (!iso) return undefined;
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return undefined;
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
