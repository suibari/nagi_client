import { classifyFailure, hasAuthFailure } from '$lib/errors/failure-kind';
import { failureText, type FailureText } from '$lib/errors/failure-message';
import { failedRequestHost, serverForHost, type FailureServer } from '$lib/errors/failure-server';
import { m } from '$lib/i18n/i18n.svelte';
import { isTransientOAuthFailure } from './diagnostics';

/** 起動時の復元のやり直しまでの待ち時間（AUTH-02）。最後の値を繰り返す。 */
export const RESTORE_RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 300_000];

/** 起動時の復元を待つ上限（AUTH-02）。 */
export const STARTUP_RESTORE_TIMEOUT_MS = 10_000;

export type RestoreWaitingKind = 'offline' | 'unavailable' | 'slow' | 'unknown';

/** 起動時の復元が上限までに返らなかった。宛先は分からない。 */
export class RestoreTimeoutError extends Error {
	override name = 'TimeoutError';
	constructor() {
		super('Startup session restore timed out');
	}
}

/**
 * 復元を上限つきで待つ。打ち切るのは待つ側だけで、元の復元は続ける
 * （ライブラリは更新の通信や Web Lock の待ちに signal を受けないため止められない）。
 */
export function withRestoreTimeout<T>(
	pending: Promise<T>,
	ms: number = STARTUP_RESTORE_TIMEOUT_MS,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new RestoreTimeoutError()), ms);
	});
	return Promise.race([pending, timeout]).finally(() => clearTimeout(timer));
}

/**
 * 復元を同時に1本だけ走らせる。前の復元が終わっていなければ、新しく呼ばずにそれを待つ。
 * 同じアカウントの復元はライブラリの Web Lock で順番待ちになるので、重ねると待ちが積み上がる。
 * 待つのを打ち切った復元（`pending` の起動時の復元を含む）が後から成功したら、その結果を使い、
 * `onLateSuccess` で知らせる。
 */
export function singleFlightRestore<T>(
	start: () => Promise<T>,
	pending?: Promise<T | undefined>,
	onLateSuccess?: () => void,
): () => Promise<T> {
	let current: Promise<T> | undefined;
	let settled: { value: T } | undefined;
	const track = (attempt: Promise<T>) => {
		current = attempt;
		attempt.then(
			(value) => {
				settled ??= { value };
				if (current === attempt) current = undefined;
				onLateSuccess?.();
			},
			() => {
				if (current === attempt) current = undefined;
			},
		);
		return attempt;
	};
	if (pending) {
		track(
			pending.then((value) => {
				// 保存分が見つからなかった。次のやり直しで、改めて保存分を確かめる。
				if (value === undefined) throw new RestoreTimeoutError();
				return value;
			}),
		);
	}
	return () => (settled ? Promise.resolve(settled.value) : (current ?? track(start())));
}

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

/**
 * 起動時の復元をやり直してよいか（AUTH-02）。理由の分からない失敗は、保存分が残っていると
 * 確かめられたときだけやり直す。
 */
export async function canRetryRestore(
	error: unknown,
	hasStoredSession: () => Promise<boolean | null>,
): Promise<boolean> {
	if (isRetryableRestoreFailure(error)) return true;
	return !hasAuthFailure(error) && (await hasStoredSession()) === true;
}

export type RestoreWaiting = { kind: RestoreWaitingKind; host: string | null };

export function restoreWaitingState(error: unknown): RestoreWaiting {
	if (classifyFailure(error) === 'offline') return { kind: 'offline', host: null };
	if (error instanceof RestoreTimeoutError) return { kind: 'slow', host: null };
	if (!isRetryableRestoreFailure(error)) return { kind: 'unknown', host: null };
	return { kind: 'unavailable', host: failedRequestHost(error) };
}

/** やり直し中の案内。エラーの切り分けのため、接続できないサーバーを名指しする（AUTH-02・UI-24）。 */
export function describeRestoreWaiting(waiting: RestoreWaiting): FailureText {
	if (waiting.kind === 'offline') return failureText(m.oauthRestoreWaitingOffline(), null);
	if (waiting.kind === 'slow') return failureText(m.oauthRestoreWaitingSlow(), null);
	if (waiting.kind === 'unknown') return failureText(m.oauthRestoreWaitingUnknown(), null);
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
			// 見えていない間に復元（更新の可能性がある）を始めると、アプリの終了と
			// 重なって新しいトークンを保存できないことがある（AUTH-27）。
			// 時間が来ても、接続が戻っても、見えるようになるまで待つ。
			if (globalThis.document && document.visibilityState !== 'visible') return;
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
 * やり直せる失敗のあいだ `attempt` をやり直し、成功するか、やり直しても通らない失敗で終える。
 * 回数の上限は設けない（打ち切ると未ログインと確定してしまうため）。
 */
export async function retryRestore<T>(
	attempt: () => Promise<T>,
	onWaiting: (error: unknown) => void,
	canRetry: (error: unknown) => boolean | Promise<boolean> = isRetryableRestoreFailure,
	delays: readonly number[] = RESTORE_RETRY_DELAYS_MS,
): Promise<T> {
	for (let index = 0; ; index++) {
		await waitForRetry(delays[Math.min(index, delays.length - 1)]);
		try {
			return await attempt();
		} catch (error) {
			if (!(await canRetry(error))) throw error;
			onWaiting(error);
		}
	}
}
