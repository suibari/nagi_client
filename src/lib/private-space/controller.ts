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
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { rememberPrivateSpace } from './remembered';
import { isStaleMigration, runMigration, type MigrationStep } from './migrate';
import {
	applyWrites,
	ensureSpace,
	getDelegationToken,
	listAllRecords,
	probeSpaceSupport,
	putRecord,
	SpaceCallError,
	type PdsSpaceSupport,
} from './pds';
import { SETTINGS_COLLECTIONS, pendingOffWrites, settingsMirrorWrites } from './settings';
import { privateStorage } from './state.svelte';

/**
 * 保存先の読み込み・AppView への取り込み依頼・移行と戻す操作（PREF-04〜07）。
 * 画面（/settings/data-storage）と、appview.ts の書き込みの振り分けから使う。
 */

/** 受け渡しを詰めすぎない。AppView の credential は10分なので、その半分より短くする。 */
const HAND_OFF_INTERVAL_MS = 2 * 60_000;
const handOffState = new WeakMap<OAuthSession, { last: number; failed: boolean }>();

/** 保存先を確かめられなかったときの最後のエラー。書き先を決められない操作の失敗の理由に使う。 */
const statusFailures = new WeakMap<object, unknown>();

export const privateStorageLoadFailure = (current: object): unknown => statusFailures.get(current);

export async function loadPrivateStorage(did: string): Promise<void> {
	const current = get(session);
	if (!current || current.did !== did) return;
	let status;
	try {
		status = await getPrivateSpaceStatus(current);
		statusFailures.delete(current);
	} catch (error) {
		// 旧い AppView や一時的な失敗。保存先は Nagi のままとして扱う（書き込みは 409 で気づける）。
		statusFailures.set(current, error);
		return;
	}
	if (get(session) !== current) return;
	if (isStaleMigration(status)) {
		status = await abortPrivateSpaceMigration(current).catch(() => status!);
		if (get(session) !== current) return;
		postFollowNotice.notify(m.privateSpaceMigrationInterrupted());
	}
	privateStorage.apply(did, status);
	// 保存先が自分の PDS なら、次のログインでも space の権限を要求する（AUTH-09）。
	rememberPrivateSpace(did, status.storage === 'space');
	if (status.storage === 'space') void handOffAndSettleSettings(current);
}

async function handOffAndSettleSettings(current: OAuthSession) {
	await handOffPrivateSpace({ force: true }, current);
	await settlePrivateSettings(current);
}

const settling = new WeakMap<OAuthSession, Promise<void>>();

/**
 * 機能のスイッチを space に合わせる（PREF-11・PREF-12）。移行済みでまだ移していなければ移し、
 * space へ書けなかった OFF が AppView に残っていれば space へ書き直す。どちらも失敗しても例外にしない
 * （移す前は AppView が正本のまま、書き直す前は AppView が止めた状態を優先している）。
 */
export function settlePrivateSettings(current = get(session)): Promise<void> {
	if (!current || get(session) !== current || !privateStorage.isSpace(current.did))
		return Promise.resolve();
	const running = settling.get(current);
	if (running) return running;
	const task = (async () => {
		try {
			if (privateStorage.settingsStorage === 'appview') await moveSettings(current);
			else if (
				privateStorage.settingsInSpace(current.did) &&
				privateStorage.pendingFeatureOffs.length
			)
				await rewritePendingOffs(current);
		} catch (error) {
			if (get(session) === current && error instanceof SpaceCallError && error.status === 403)
				privateStorage.needsReauth = true;
			console.warn('[private-space] settings sync failed');
		} finally {
			settling.delete(current);
		}
	})();
	settling.set(current, task);
	return task;
}

const listSettings = async (current: OAuthSession) =>
	(
		await Promise.all(SETTINGS_COLLECTIONS.map((collection) => listAllRecords(current, collection)))
	).flat();

/** 移行済みの人の設定だけを移す。照合が食い違えば1回だけ書き直す（PREF-05 と同じ回数）。 */
async function moveSettings(current: OAuthSession) {
	for (let attempt = 0; attempt < 2; attempt++) {
		const [{ records }, existing] = await Promise.all([
			exportPrivateData(current, 'settings'),
			listSettings(current),
		]);
		if (get(session) !== current) return;
		const writes = settingsMirrorWrites(records, existing);
		if (writes.length) await applyWrites(current, writes);
		const status = await completePrivateSpaceMigration(
			await getDelegationToken(current),
			current,
			'settings',
		);
		if (get(session) !== current) return;
		privateStorage.apply(current.did, status);
		if (status.settingsStorage === 'space') return;
	}
}

async function rewritePendingOffs(current: OAuthSession) {
	const writes = await pendingOffWrites(
		privateStorage.pendingFeatureOffs,
		await listSettings(current),
	);
	if (get(session) !== current) return;
	for (const write of writes) await putRecord(current, write);
	await handOffPrivateSpace({ force: true }, current);
}

export async function refreshPrivateStorage(): Promise<void> {
	const did = get(session)?.did;
	if (did) await loadPrivateStorage(did);
}

/**
 * AppView に space を取り込ませる（PREF-07）。失敗しても例外にしない。PDS への書き込みは
 * 終わっているので、保存としては成功しており、次の機会（開いたとき・戻ったとき）に依頼し直す。
 */
export async function handOffPrivateSpace(
	options: { force?: boolean; anyStorage?: boolean } = {},
	current = get(session),
): Promise<void> {
	if (!current || get(session) !== current) return;
	// Nagi に戻した人も、space のリアクションを消したら取り込ませる（API-13）。
	if (!options.anyStorage && !privateStorage.isSpace(current.did)) return;
	const state = handOffState.get(current) ?? { last: 0, failed: false };
	if (!options.force && !state.failed && Date.now() - state.last < HAND_OFF_INTERVAL_MS) return;
	state.last = Date.now();
	handOffState.set(current, state);
	try {
		const token = await getDelegationToken(current);
		if (get(session) !== current) return;
		const status = await syncPrivateSpace(token, current);
		state.failed = status.outcome === 'failed' || status.outcome === 'no_credential';
		if (get(session) === current) privateStorage.apply(current.did, status);
	} catch {
		state.failed = true;
		console.warn('[private-space] hand-off failed');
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
	const stillCurrent = () => {
		if (get(session) !== current) throw new Error('OAuth session changed');
	};
	const outcome = await runMigration(
		current.did,
		{
			begin: (space) => beginPrivateSpaceMigration(space, current),
			ensureSpace: () => {
				stillCurrent();
				return ensureSpace(current);
			},
			exportRecords: async () => {
				stillCurrent();
				return (await exportPrivateData(current)).records;
			},
			listExisting: () => listAllRecords(current),
			applyWrites: (writes) => {
				stillCurrent();
				return applyWrites(current, writes);
			},
			delegationToken: () => getDelegationToken(current),
			complete: (token) => {
				stillCurrent();
				return completePrivateSpaceMigration(token, current);
			},
			abort: () => abortPrivateSpaceMigration(current),
		},
		onStep,
	);
	stillCurrent();
	if ('error' in outcome && outcome.error) console.warn('[private-space] migration failed');
	if (outcome.status) privateStorage.apply(current.did, outcome.status);
	else await refreshPrivateStorage();
	if (outcome.result === 'migrated') {
		rememberPrivateSpace(current.did, true);
		void handOffPrivateSpace({ force: true }, current);
	}
	return outcome.result;
}

/** Nagi 保存へ戻す（PREF-06）。PDS の space は消さない。 */
export async function revertToNagi(): Promise<void> {
	const current = get(session);
	if (!current) return;
	const status = await abortPrivateSpaceMigration(current);
	if (get(session) !== current) return;
	privateStorage.apply(current.did, status);
	rememberPrivateSpace(current.did, false);
}
