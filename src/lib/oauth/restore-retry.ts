import { classifyFailure, hasAuthFailure } from '$lib/errors/failure-kind';
import { isTransientOAuthFailure } from './diagnostics';

/** 起動時の復元のやり直しまでの待ち時間（AUTH-02）。最後の値を繰り返す。 */
export const RESTORE_RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 30_000, 60_000];

export type RestoreWaitingKind = 'offline' | 'unavailable';

/**
 * 起動時の復元の失敗が、保存したセッションを残したままの一時的なものか（AUTH-02）。
 * ライブラリは更新の拒否やトークンのエラーで保存分を消すので、それらはオフライン中でも除く。
 */
export function isRetryableRestoreFailure(error: unknown): boolean {
	if (hasAuthFailure(error)) return false;
	if (isTransientOAuthFailure(error)) return true;
	const kind = classifyFailure(error);
	return kind === 'offline' || kind === 'unavailable';
}

export const restoreWaitingKind = (error: unknown): RestoreWaitingKind =>
	classifyFailure(error) === 'offline' ? 'offline' : 'unavailable';

let wakeWaiting: (() => void) | undefined;

/** やり直しの待ち時間を飛ばして、すぐにやり直す。 */
export function retryRestoreNow(): void {
	wakeWaiting?.();
}

function waitForRetry(ms: number): Promise<void> {
	return new Promise((resolve) => {
		const onVisible = () => {
			if (document.visibilityState === 'visible') wake();
		};
		const wake = () => {
			clearTimeout(timer);
			globalThis.removeEventListener?.('online', wake);
			globalThis.document?.removeEventListener('visibilitychange', onVisible);
			if (wakeWaiting === wake) wakeWaiting = undefined;
			resolve();
		};
		const timer = setTimeout(wake, ms);
		globalThis.addEventListener?.('online', wake);
		globalThis.document?.addEventListener('visibilitychange', onVisible);
		wakeWaiting = wake;
	});
}

/**
 * 一時的な失敗のあいだ `attempt` をやり直し、成功するか、やり直しても通らない失敗で終える。
 * 回数の上限は設けない（打ち切ると未ログインと確定してしまうため）。
 */
export async function retryRestore<T>(
	attempt: () => Promise<T>,
	onWaiting: (kind: RestoreWaitingKind) => void,
	delays: readonly number[] = RESTORE_RETRY_DELAYS_MS,
): Promise<T> {
	for (let index = 0; ; index++) {
		await waitForRetry(delays[Math.min(index, delays.length - 1)]);
		try {
			return await attempt();
		} catch (error) {
			if (!isRetryableRestoreFailure(error)) throw error;
			onWaiting(restoreWaitingKind(error));
		}
	}
}
