import { get } from 'svelte/store';
import { getPrivateSpaceStatus } from '$lib/api/appview';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { hasPrivateSpaceScope } from '$lib/optin/scope-optin';
import { applyWrites, listAllRecords, SpaceCallError } from './pds';

/**
 * 全データ削除での space の扱い（PROFILE-10）。
 * - none: space に Nagi のデータは無い（保存先の記録が無い）
 * - delete: 消せる
 * - reauth: データがありうるのに、このセッションに space の権限が無い
 */
export type PrivateSpaceDeletionPlan = 'none' | 'delete' | 'reauth';

/** 何かを消す前に呼ぶ。保存先の状態を読めなければ例外のまま返し、削除を始めさせない。 */
export async function planPrivateSpaceDeletion(
	current: OAuthSession,
): Promise<PrivateSpaceDeletionPlan> {
	const status = await getPrivateSpaceStatus(current);
	if (!status.space && status.storage === 'appview') return 'none';
	if (get(session) !== current) throw new Error('OAuth session changed');
	return (await hasPrivateSpaceScope()) ? 'delete' : 'reauth';
}

/** space が無い、または PDS が Spaces を持たない。消すものは無い。 */
function nothingToDelete(error: unknown) {
	if (!(error instanceof SpaceCallError)) return false;
	return (
		error.status === 404 ||
		error.status === 501 ||
		error.code === 'MethodNotImplemented' ||
		error.code === 'XRPCNotSupported' ||
		(error.code?.endsWith('NotFound') ?? false)
	);
}

async function listOwnRecords(current: OAuthSession) {
	try {
		return await listAllRecords(current);
	} catch (error) {
		if (nothingToDelete(error)) return [];
		throw error;
	}
}

/**
 * space にある本人のレコードを、コレクションを問わずすべて消す。
 * space の型は Nagi 専用なので、PRIVATE に無い古い・将来のコレクションも残さない。
 */
export async function deleteAllPrivateSpaceRecords(current: OAuthSession): Promise<void> {
	const records = await listOwnRecords(current);
	if (!records.length) return;
	await applyWrites(
		current,
		records.map(({ collection, rkey }) => ({ op: 'delete' as const, collection, rkey })),
	);
	const left = await listOwnRecords(current);
	if (left.length) throw new Error('Some private space records could not be deleted');
}
