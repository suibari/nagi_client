/**
 * トークンの更新が一時的に失敗したアカウントの記録と、更新の再試行（AUTH-23）。
 * 記録はこのページの間だけ持つ（端末には保存しない）。
 */
const deferredRefreshes = new Set<string>();

export function markRefreshDeferred(did: string): void {
	deferredRefreshes.add(did);
}

/** 更新に成功した、またはセッションが無くなったときに外す。 */
export function clearRefreshDeferred(did: string): void {
	deferredRefreshes.delete(did);
}

/** 拒否の直前に、同じアカウントの更新が一時的に失敗していたか（SEO-11）。 */
export function wasRefreshDeferred(did: string): boolean {
	return deferredRefreshes.has(did);
}

/** 再試行までの待ち時間。最後の値を上限として繰り返す。 */
export const REFRESH_RETRY_DELAYS_MS = [5_000, 30_000, 120_000, 600_000] as const;

export type RefreshRetry = {
	/** 一時的な失敗を受けて、次の再試行を予約する。予約済みなら何もしない。 */
	schedule(): void;
	/** 予約中なら待たずに試す（通信の復帰時）。 */
	retryNow(): void;
	/** 成功・セッションの終了で、予約と待ち時間を初めに戻す。 */
	reset(): void;
	readonly pending: boolean;
};

export type RefreshRetryVisibility = {
	/** 画面が見えていないか。見えていない間は試し直しを始めない。 */
	hidden(): boolean;
	/** 画面が見えるようになったら一度だけ呼ぶ。解除関数を返す。 */
	onVisible(callback: () => void): () => void;
};

const documentVisibility: RefreshRetryVisibility = {
	hidden: () => typeof document !== 'undefined' && document.visibilityState !== 'visible',
	onVisible(callback) {
		if (typeof document === 'undefined') return () => {};
		const listener = () => {
			if (document.visibilityState !== 'visible') return;
			document.removeEventListener('visibilitychange', listener);
			callback();
		};
		document.addEventListener('visibilitychange', listener);
		return () => document.removeEventListener('visibilitychange', listener);
	},
};

/**
 * 再試行の結果は attempt の中で更新の成否として届き、schedule か reset が呼ばれる前提で組む。
 * attempt 自体の成否はここでは見ない。
 */
export function createRefreshRetry(
	attempt: () => Promise<unknown>,
	delays: readonly number[] = REFRESH_RETRY_DELAYS_MS,
	visibility: RefreshRetryVisibility = documentVisibility,
): RefreshRetry {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopWaitingVisible: (() => void) | undefined;
	let failures = 0;

	const run = () => {
		timer = undefined;
		// 見えていない間に更新を始めると、アプリの終了と重なって新しいトークンを
		// 保存できないことがある（AUTH-27）。見えるようになってから試す。
		if (visibility.hidden()) {
			stopWaitingVisible ??= visibility.onVisible(() => {
				stopWaitingVisible = undefined;
				run();
			});
			return;
		}
		failures++;
		void attempt().catch(() => {
			// 一時的な失敗なら schedule が呼ばれている。
		});
	};

	return {
		schedule() {
			if (timer !== undefined || stopWaitingVisible) return;
			timer = setTimeout(run, delays[Math.min(failures, delays.length - 1)]);
		},
		retryNow() {
			if (timer === undefined) return;
			clearTimeout(timer);
			run();
		},
		reset() {
			if (timer !== undefined) clearTimeout(timer);
			timer = undefined;
			stopWaitingVisible?.();
			stopWaitingVisible = undefined;
			failures = 0;
		},
		get pending() {
			return timer !== undefined || stopWaitingVisible !== undefined;
		},
	};
}
