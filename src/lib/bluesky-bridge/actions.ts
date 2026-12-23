import { get } from 'svelte/store';
import { ApiRequestError, isAuthorizationError, isNotImplementedError } from '$lib/api/appview';
import { session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
import { grantedOptIns } from '$lib/optin/scope-optin';

export type BridgeErrorKind =
	| 'auth'
	| 'unavailable'
	| 'not_registered'
	| 'rate_limited'
	| 'queue_full'
	| 'activity_analysis_paused'
	| 'other';

/**
 * 引き継ぎのAPIの失敗を、画面の出し分けに使う種類へ分ける（PROFILE-11、API-22）。
 * not_registered は 403 なので、権限不足（再認可）より先に見る。
 */
export function classifyBridgeError(error: unknown): BridgeErrorKind {
	if (error instanceof ApiRequestError) {
		if (error.code === 'not_registered') return 'not_registered';
		if (error.code === 'rate_limited') return 'rate_limited';
		if (error.code === 'queue_full') return 'queue_full';
		// アクティビティ解析を止めているあいだは始められない（PROFILE-22、API-44）。
		if (error.code === 'activity_analysis_paused') return 'activity_analysis_paused';
	}
	if (isNotImplementedError(error)) return 'unavailable';
	if (isAuthorizationError(error)) return 'auth';
	return 'other';
}

/** 新しいAPIの権限を持たない古いセッションを、今の画面へ戻る形で再認可する。 */
export async function reauthorizeBridge(returnTo: string): Promise<void> {
	const current = get(session);
	if (!current) return;
	setOAuthReturnTo(returnTo);
	await signIn(current.did, { ...(await grantedOptIns()), refreshPermissions: true });
}
