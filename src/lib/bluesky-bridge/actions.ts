import { get } from 'svelte/store';
import { isAuthorizationError, isNotImplementedError } from '$lib/api/appview';
import { session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
import { grantedOptIns } from '$lib/optin/scope-optin';

export type BridgeErrorKind = 'auth' | 'unavailable' | 'other';

/** 引き継ぎのAPIの失敗を、画面の出し分けに使う3種類へ分ける（PROFILE-09）。 */
export function classifyBridgeError(error: unknown): BridgeErrorKind {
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
