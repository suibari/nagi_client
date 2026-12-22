import { classifyFailure, hasAuthFailure } from '$lib/errors/failure-kind';
import { failureText, type FailureText } from '$lib/errors/failure-message';
import { failedRequestHost, serverForHost, type FailureServer } from '$lib/errors/failure-server';
import { m } from '$lib/i18n/i18n.svelte';
import { isTransientOAuthFailure } from './diagnostics';

/** 起動時の復元のやり直しまでの待ち時間（AUTH-02）。最後の値を繰り返す。 */
export const RESTORE_RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 300_000];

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

export type RestoreWaiting = { kind: RestoreWaitingKind; host: string | null };

export const restoreWaitingState = (error: unknown): RestoreWaiting =>
	classifyFailure(error) === 'offline'
		? { kind: 'offline', host: null }
		: { kind: 'unavailable', host: failedRequestHost(error) };

/** やり直し中の案内。エラーの切り分けのため、接続できないサーバーを名指しする（AUTH-02・UI-24）。 */
export function describeRestoreWaiting(waiting: RestoreWaiting): FailureText {
	if (waiting.kind === 'offline') return failureText(m.oauthRestoreWaitingOffline(), null);
	const server = serverForHost(waiting.host);
	return failureText(restoreWaitingMessage(server), server);
}

function restoreWaitingMessage(server: FailureServer | null): string {
	if (server?.kind === 'nagi') return m.oauthRestoreWaitingNagi();
	if (server?.kind === 'bluesky') return m.oauthRestoreWaitingBluesky({ host: server.host });
	if (server?.kind === 'user') return m.oauthRestoreWaitingHost({ host: server.host });
	return m.oauthRestoreWaitingUnavailable();
}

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
	onWaiting: (waiting: RestoreWaiting) => void,
	delays: readonly number[] = RESTORE_RETRY_DELAYS_MS,
): Promise<T> {
	for (let index = 0; ; index++) {
		await waitForRetry(delays[Math.min(index, delays.length - 1)]);
		try {
			return await attempt();
		} catch (error) {
			if (!isRetryableRestoreFailure(error)) throw error;
			onWaiting(restoreWaitingState(error));
		}
	}
}
