import { classifyFailure, hasAuthFailure } from '$lib/errors/failure-kind';
import { m } from '$lib/i18n/i18n.svelte';
import { isTransientOAuthFailure } from './diagnostics';
import { NAGI_SIGNUP_URL } from './signup-hosts';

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

/**
 * 失敗した要求の宛先のホスト名。ライブラリのエラーは、要求を `request`（FetchRequestError）、
 * 応答を `response`（FetchResponseError・OAuthResponseError）、または `cause` の Request に持つ。
 */
export function failedRequestHost(error: unknown): string | null {
	let current: unknown = error;
	// cause を循環して持つエラーで止まらないよう、深さを区切る。
	for (let depth = 0; depth < 6 && current && typeof current === 'object'; depth++) {
		const node = current as {
			url?: unknown;
			request?: { url?: unknown };
			response?: { url?: unknown };
			cause?: unknown;
		};
		for (const url of [
			node.request?.url,
			node.response?.url,
			typeof Request !== 'undefined' && current instanceof Request ? node.url : undefined,
		]) {
			if (typeof url !== 'string' || !url) continue;
			try {
				return new URL(url).host || null;
			} catch {
				// 相対URLなどは宛先として使わない。
			}
		}
		current = node.cause;
	}
	return null;
}

export const restoreWaitingState = (error: unknown): RestoreWaiting =>
	classifyFailure(error) === 'offline'
		? { kind: 'offline', host: null }
		: { kind: 'unavailable', host: failedRequestHost(error) };

const NAGI_SERVER_HOST = new URL(NAGI_SIGNUP_URL).host;

/** やり直し中の案内。エラーの切り分けのため、接続できないサーバーを名指しする（AUTH-02）。 */
export function restoreWaitingMessage(waiting: RestoreWaiting): string {
	if (waiting.kind === 'offline') return m.oauthRestoreWaitingOffline();
	if (waiting.host === NAGI_SERVER_HOST) return m.oauthRestoreWaitingNagi();
	if (waiting.host) return m.oauthRestoreWaitingHost({ host: waiting.host });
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
