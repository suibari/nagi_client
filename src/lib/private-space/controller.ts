import { get } from 'svelte/store';
import {
	abortPrivateSpaceMigration,
	beginPrivateSpaceMigration,
	completePrivateSpaceMigration,
	exportPrivateData,
	getPrivateSpaceStatus,
	syncPrivateSpace,
} from '$lib/api/appview';
import { postFollowNotice } from '$lib/feed/post-follow.svelte';
import { m } from '$lib/i18n/i18n.svelte';
import { session } from '$lib/oauth/session.svelte';
import { setOptIn } from '$lib/optin/scope-optin';
import { isStaleMigration, runMigration, type MigrationStep } from './migrate';
import {
	applyWrites,
	ensureSpace,
	getDelegationToken,
	listAllRecords,
	probeSpaceSupport,
	type PdsSpaceSupport,
} from './pds';
import { privateStorage } from './state.svelte';

/**
 * 保存先の読み込み・AppView への取り込み依頼・移行と戻す操作（PREF-04〜07）。
 * 画面（/settings/data-storage）と、appview.ts の書き込みの振り分けから使う。
 */

/** 受け渡しを詰めすぎない。AppView の credential は10分なので、その半分より短くする。 */
const HAND_OFF_INTERVAL_MS = 2 * 60_000;
let lastHandOff = 0;
let handOffPending = false;

export async function loadPrivateStorage(did: string): Promise<void> {
	let status;
	try {
		status = await getPrivateSpaceStatus();
	} catch {
		// 旧い AppView や一時的な失敗。保存先は Nagi のままとして扱う（書き込みは 409 で気づける）。
		return;
	}
	if (get(session)?.did !== did) return;
	if (isStaleMigration(status)) {
		status = await abortPrivateSpaceMigration().catch(() => status!);
		postFollowNotice.notify(m.privateSpaceMigrationInterrupted());
	}
	privateStorage.apply(did, status);
	// 保存先が自分の PDS なら、次のログインでも space の権限を要求する（AUTH-09）。
	if (status.storage === 'space') setOptIn('privateSpace', true);
	if (status.storage === 'space') void handOffPrivateSpace({ force: true });
}

export async function refreshPrivateStorage(): Promise<void> {
	const did = get(session)?.did;
	if (did) await loadPrivateStorage(did);
}

/**
 * AppView に space を取り込ませる（PREF-07）。失敗しても例外にしない。PDS への書き込みは
 * 終わっているので、保存としては成功しており、次の機会（開いたとき・戻ったとき）に依頼し直す。
 */
export async function handOffPrivateSpace(options: { force?: boolean } = {}): Promise<void> {
	const current = get(session);
	if (!current || !privateStorage.isSpace(current.did)) return;
	if (!options.force && !handOffPending && Date.now() - lastHandOff < HAND_OFF_INTERVAL_MS) return;
	lastHandOff = Date.now();
	try {
		const status = await syncPrivateSpace(await getDelegationToken(current));
		handOffPending = false;
		if (get(session)?.did === current.did) privateStorage.apply(current.did, status);
	} catch (error) {
		handOffPending = true;
		console.warn('[private-space] hand-off failed', error);
	}
}

/** 開いている間、タブに戻ったとき・通信が戻ったときに取り込みを依頼する。 */
export function startPrivateSpaceHandOff(): () => void {
	const onVisible = () => {
		if (document.visibilityState === 'visible') void handOffPrivateSpace();
	};
	const onOnline = () => void handOffPrivateSpace();
	document.addEventListener('visibilitychange', onVisible);
	window.addEventListener('online', onOnline);
	return () => {
		document.removeEventListener('visibilitychange', onVisible);
		window.removeEventListener('online', onOnline);
	};
}

export async function checkPdsSupport(): Promise<PdsSpaceSupport> {
	const current = get(session);
	if (!current) return 'unknown';
	return probeSpaceSupport(current);
}

/** 移行する。結果は保存先に反映し、呼び出し側には移行できたかを返す。 */
export async function migratePrivateData(
	onStep: (step: MigrationStep) => void,
): Promise<'migrated' | 'reverted'> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	const outcome = await runMigration(
		current.did,
		{
			begin: beginPrivateSpaceMigration,
			ensureSpace: () => ensureSpace(current),
			exportRecords: async () => (await exportPrivateData()).records,
			listExisting: () => listAllRecords(current),
			applyWrites: (writes) => applyWrites(current, writes),
			delegationToken: () => getDelegationToken(current),
			complete: completePrivateSpaceMigration,
			abort: abortPrivateSpaceMigration,
		},
		onStep,
	);
	if ('error' in outcome && outcome.error)
		console.warn('[private-space] migration failed', outcome.error);
	if (outcome.status) privateStorage.apply(current.did, outcome.status);
	else await refreshPrivateStorage();
	if (outcome.result === 'migrated') {
		setOptIn('privateSpace', true);
		void handOffPrivateSpace({ force: true });
	}
	return outcome.result;
}

/** Nagi 保存へ戻す（PREF-06）。PDS の space は消さない。 */
export async function revertToNagi(): Promise<void> {
	const current = get(session);
	if (!current) return;
	const status = await abortPrivateSpaceMigration();
	privateStorage.apply(current.did, status);
	setOptIn('privateSpace', false);
}
