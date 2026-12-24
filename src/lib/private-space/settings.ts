import type { FeatureSwitches, NagiFeatureSwitch } from '$lib/api/types';
import { mirrorWrites, type SpaceRecordView } from './pds';
import { PRIVATE, activityAnalysisPauseRkey, record, type PrivateRecordWrite } from './records';
import type { PendingFeatureOff } from './state.svelte';

/**
 * 機能のスイッチ（PROFILE-22・PROFILE-23）を自分の PDS の space へ書く形にする（PREF-10）。
 * 通信はここでしない。呼び出し側（writes.ts・controller.ts）が space の今の中身を渡し、返した分を
 * putRecord（作成か更新かを問わない）で書く。
 *
 * - activityAnalysis 以外は1スイッチ1レコード。rkey はスイッチの名前。
 * - activityAnalysis は止めていた期間のレコード。止めると期間を始め、再開すると終わっていない期間を閉じる。
 */

export const SETTINGS_COLLECTIONS = [PRIVATE.featureSwitch, PRIVATE.activityAnalysisPause] as const;

type PauseValue = { startedAt?: unknown; endedAt?: unknown };
const pauseOf = (item: Pick<SpaceRecordView, 'value'>) => item.value as PauseValue;
const time = (value: unknown) => (typeof value === 'string' ? Date.parse(value) : Number.NaN);

/** その時刻を含む停止期間が space にあるか。AppView が受け付けた OFF が反映済みかの判定と同じ。 */
const covered = (pauses: Pick<SpaceRecordView, 'value'>[], at: number) =>
	pauses.some((item) => {
		const { startedAt, endedAt } = pauseOf(item);
		const start = time(startedAt);
		const end = endedAt === undefined ? Number.POSITIVE_INFINITY : time(endedAt);
		return start <= at && end > at;
	});

export async function featureSwitchWrites(
	changes: Partial<FeatureSwitches>,
	pauses: SpaceRecordView[],
	pending: PendingFeatureOff[],
	at: string,
): Promise<PrivateRecordWrite[]> {
	const writes: PrivateRecordWrite[] = [];
	for (const [feature, enabled] of Object.entries(changes) as [NagiFeatureSwitch, boolean][]) {
		if (feature === 'activityAnalysis') continue;
		writes.push(record(PRIVATE.featureSwitch, feature, { enabled, updatedAt: at }));
	}
	const analysis = changes.activityAnalysis;
	if (analysis === false) {
		writes.push(
			record(PRIVATE.activityAnalysisPause, await activityAnalysisPauseRkey(at), {
				startedAt: at,
			}),
		);
	} else if (analysis === true) {
		for (const item of pauses) {
			if (pauseOf(item).endedAt !== undefined) continue;
			writes.push(record(PRIVATE.activityAnalysisPause, item.rkey, { ...item.value, endedAt: at }));
		}
		// space へ書けなかったときに AppView が受け付けた OFF。その時刻から再開までを止めていた期間として残す。
		const accepted = pending.find((item) => item.feature === 'activityAnalysis');
		if (accepted && !covered(pauses, Date.parse(accepted.at)))
			writes.push(
				record(PRIVATE.activityAnalysisPause, await activityAnalysisPauseRkey(accepted.at), {
					startedAt: new Date(accepted.at).toISOString(),
					endedAt: at,
				}),
			);
	}
	return writes;
}

/**
 * AppView が受け付けた OFF（space へ書けなかった分）を space へ書き直す。space のほうが新しければ書かない
 * （別の端末で後から再開した分を、古い OFF で上書きしない）。
 */
export async function pendingOffWrites(
	pending: PendingFeatureOff[],
	existing: SpaceRecordView[],
): Promise<PrivateRecordWrite[]> {
	const switches = new Map(
		existing
			.filter((item) => item.collection === PRIVATE.featureSwitch)
			.map((item) => [item.rkey, item]),
	);
	const pauses = existing.filter((item) => item.collection === PRIVATE.activityAnalysisPause);
	const writes: PrivateRecordWrite[] = [];
	for (const { feature, at } of pending) {
		const acceptedAt = Date.parse(at);
		if (Number.isNaN(acceptedAt)) continue;
		if (feature === 'activityAnalysis') {
			if (covered(pauses, acceptedAt)) continue;
			writes.push(
				record(PRIVATE.activityAnalysisPause, await activityAnalysisPauseRkey(at), {
					startedAt: new Date(at).toISOString(),
				}),
			);
			continue;
		}
		const current = switches.get(feature);
		if (current && time(current.value.updatedAt) >= acceptedAt) continue;
		writes.push(
			record(PRIVATE.featureSwitch, feature, {
				enabled: false,
				updatedAt: new Date(at).toISOString(),
			}),
		);
	}
	return writes;
}

/** 設定だけを移すときの書き込み。space の設定のコレクションを、AppView の書き出しと同じにする。 */
export const settingsMirrorWrites = (desired: PrivateRecordWrite[], existing: SpaceRecordView[]) =>
	mirrorWrites(
		desired,
		existing.filter((item) =>
			(SETTINGS_COLLECTIONS as readonly string[]).includes(item.collection),
		),
	);
