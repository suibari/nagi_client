/**
 * 更新の可能性があるセッション取得の進行状況（AUTH-27）。
 *
 * 更新のトークンは1回しか使えない。認可サーバーが新しいトークンを返した後、
 * 端末へ保存する前にページが終わると、次回は使い終えたトークンを送ることになり、
 * 再利用の検知でセッション全体が失効する（#564、reason: replayed）。
 * 全面遷移の前にここで完了を待てば、その窓を閉じられる。
 * 記録はこのページの間だけ持ち、端末には保存しない。
 */

/** 全面遷移の前に更新の完了を待つ上限。返らない更新で遷移を止め続けない。 */
export const FULL_NAVIGATION_REFRESH_WAIT_MS = 5_000;

const inFlight = new Set<Promise<unknown>>();

/** 更新の可能性がある取得を記録する。元の promise をそのまま返す。 */
export function trackRefresh<T>(pending: Promise<T>): Promise<T> {
	inFlight.add(pending);
	const done = () => inFlight.delete(pending);
	pending.then(done, done);
	return pending;
}

export function refreshInFlight(): boolean {
	return inFlight.size > 0;
}

/**
 * 進行中の取得がすべて終わるまで待つ。上限までに終われば true。
 * 待っている間に始まった取得も対象にするが、上限は延ばさない。
 */
export async function waitForRefreshIdle(
	timeoutMs: number = FULL_NAVIGATION_REFRESH_WAIT_MS,
): Promise<boolean> {
	const deadline = Date.now() + timeoutMs;
	while (inFlight.size > 0) {
		const remaining = deadline - Date.now();
		if (remaining <= 0) return false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const timedOut = new Promise<'timeout'>((resolve) => {
			timer = setTimeout(() => resolve('timeout'), remaining);
		});
		const settled = Promise.allSettled([...inFlight]).then(() => 'settled' as const);
		const result = await Promise.race([settled, timedOut]).finally(() => clearTimeout(timer));
		if (result === 'timeout') return inFlight.size === 0;
	}
	return true;
}
