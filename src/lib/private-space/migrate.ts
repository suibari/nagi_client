import { mirrorWrites, type SpaceRecordView, type SpaceWrite } from './pds';
import { privateSpaceUri, type PrivateRecordWrite } from './records';
import type { PrivateSpaceStatus } from './state.svelte';

/** 移行の手順（PREF-05）。通信は呼び出し側から渡し、ここは順序と失敗時の扱いだけを持つ。 */
export type MigrationDeps = {
	begin(space: string): Promise<PrivateSpaceStatus>;
	ensureSpace(): Promise<unknown>;
	exportRecords(): Promise<PrivateRecordWrite[]>;
	listExisting(): Promise<Array<Pick<SpaceRecordView, 'collection' | 'rkey'>>>;
	applyWrites(writes: SpaceWrite[]): Promise<void>;
	delegationToken(): Promise<string>;
	complete(delegationToken: string): Promise<PrivateSpaceStatus & { mismatched: number }>;
	abort(): Promise<PrivateSpaceStatus>;
};

export type MigrationStep = 'preparing' | 'writing' | 'verifying' | 'retrying';
export type MigrationResult =
	| { result: 'migrated'; status: PrivateSpaceStatus }
	| { result: 'reverted'; status?: PrivateSpaceStatus; error?: unknown };

/** 照合し直す回数。2回続けて食い違うのは書き込み以外の原因なので、それ以上は繰り返さない。 */
const ATTEMPTS = 2;

export async function runMigration(
	did: string,
	deps: MigrationDeps,
	onStep: (step: MigrationStep) => void = () => {},
): Promise<MigrationResult> {
	onStep('preparing');
	let began = false;
	try {
		const status = await deps.begin(privateSpaceUri(did));
		if (status.storage === 'space') return { result: 'migrated', status };
		began = true;
		await deps.ensureSpace();
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			onStep(attempt === 0 ? 'writing' : 'retrying');
			// やり直しでも同じ結果になるよう、毎回 space の今の中身との差分で書く。
			const [records, existing] = await Promise.all([deps.exportRecords(), deps.listExisting()]);
			await deps.applyWrites(mirrorWrites(records, existing));
			onStep('verifying');
			const completed = await deps.complete(await deps.delegationToken());
			if (completed.storage === 'space' && completed.mismatched === 0)
				return { result: 'migrated', status: completed };
		}
		return { result: 'reverted', status: await deps.abort() };
	} catch (error) {
		// 始めていなければ戻すものは無い。戻すのに失敗しても、次に開いたときに戻す（PREF-05）。
		const status = began ? await deps.abort().catch(() => undefined) : undefined;
		return { result: 'reverted', status, error };
	}
}

/** 移行を始めてからこの時間たっても移行中なら、中断されたものとして戻す（PREF-05）。 */
export const STALE_MIGRATION_MS = 10 * 60_000;

export const isStaleMigration = (status: PrivateSpaceStatus, now = Date.now()) =>
	status.storage === 'migrating' &&
	(!status.changedAt || now - Date.parse(status.changedAt) >= STALE_MIGRATION_MS);
