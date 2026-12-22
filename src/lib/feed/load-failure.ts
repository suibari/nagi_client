import { isRateLimited } from '$lib/api/rate-limit';
import { describeFailure, type ErrorText } from '$lib/errors/failure-message';
import { NAGI_SERVER } from '$lib/errors/failure-server';
import { m } from '$lib/i18n/i18n.svelte';

/** 取得の側で利用者向けの案内に置き換えた失敗。文言をそのまま出す（ホームの権限の案内）。 */
export class FeedGuidanceError extends Error {}

/** フィードの初回の読み込みと無限スクロールの失敗の文言（FEED-32）。 */
export function feedLoadFailure(error: unknown): ErrorText {
	if (error instanceof FeedGuidanceError || isRateLimited(error)) return error.message;
	return describeFailure(error, m.feedLoadLead(), { server: NAGI_SERVER });
}
