import { postFollowNotice } from '$lib/feed/post-follow.svelte';
import { describeFailure, type FailureOverrides } from './failure-message';

/**
 * エラーの欄が無い操作の失敗を、画面下の通知で伝える（UI-25）。
 * operation と分類が同じ失敗は60秒まとめる。
 */
export function notifyFailure(
	operation: string,
	error: unknown,
	lead: string,
	overrides: FailureOverrides = {},
): void {
	const { kind, message } = describeFailure(error, lead, overrides);
	postFollowNotice.notifyError(`${operation}:${kind}`, message);
}
