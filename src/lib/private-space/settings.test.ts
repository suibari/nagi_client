import { describe, expect, it } from 'vitest';
import { PRIVATE, activityAnalysisPauseRkey, record } from './records';
import { featureSwitchWrites, pendingOffWrites, settingsMirrorWrites } from './settings';
import type { SpaceRecordView } from './pds';

// PREF-10：機能のスイッチを自分の PDS の space へ書く形。

const AT = '2026-12-24T12:00:00.000Z';
const view = (
	collection: string,
	rkey: string,
	value: Record<string, unknown>,
): SpaceRecordView => ({
	collection,
	rkey,
	cid: 'bafy',
	value: { $type: collection, ...value },
});

describe('activityAnalysisPauseRkey', () => {
	// AppView（bot-tan-core の privateSpace/rkeys.ts）と同じ値になること。
	it('開始時刻を ISO 8601 にそろえて AppView と同じ値にする', async () => {
		const expected = '19dcf38e246416002211322de1f22b558c3624c2ce40fe26104c9fd96cef52a4';
		expect(await activityAnalysisPauseRkey('2026-12-24T10:00:00.000Z')).toBe(expected);
		expect(await activityAnalysisPauseRkey('2026-12-24T19:00:00+09:00')).toBe(expected);
	});
});

describe('featureSwitchWrites', () => {
	it('activityAnalysis 以外は1スイッチ1レコードで、ON も記録として書く', async () => {
		const writes = await featureSwitchWrites({ radio: false, spacesBadge: true }, [], [], AT);
		expect(writes).toEqual([
			record(PRIVATE.featureSwitch, 'radio', { enabled: false, updatedAt: AT }),
			record(PRIVATE.featureSwitch, 'spacesBadge', { enabled: true, updatedAt: AT }),
		]);
	});

	it('アクティビティ解析を止めると、その時刻から始まる期間を書く', async () => {
		const writes = await featureSwitchWrites({ activityAnalysis: false }, [], [], AT);
		expect(writes).toEqual([
			record(PRIVATE.activityAnalysisPause, await activityAnalysisPauseRkey(AT), { startedAt: AT }),
		]);
	});

	it('再開すると終わっていない期間を閉じ、AppView が受け付けた OFF の分も期間として残す', async () => {
		const open = view(PRIVATE.activityAnalysisPause, 'open', {
			startedAt: '2026-12-20T00:00:00.000Z',
		});
		const closed = view(PRIVATE.activityAnalysisPause, 'closed', {
			startedAt: '2026-12-01T00:00:00.000Z',
			endedAt: '2026-12-02T00:00:00.000Z',
		});
		const accepted = '2026-12-24T09:00:00.000Z';
		const writes = await featureSwitchWrites(
			{ activityAnalysis: true },
			[open, closed],
			[{ feature: 'activityAnalysis', at: accepted }],
			AT,
		);
		expect(writes).toEqual([
			record(PRIVATE.activityAnalysisPause, 'open', {
				startedAt: '2026-12-20T00:00:00.000Z',
				endedAt: AT,
			}),
		]);
		// 開いていた期間が受け付けた時刻を含むので、足さない。含まなければ足す。
		const withoutOpen = await featureSwitchWrites(
			{ activityAnalysis: true },
			[closed],
			[{ feature: 'activityAnalysis', at: accepted }],
			AT,
		);
		expect(withoutOpen).toEqual([
			record(PRIVATE.activityAnalysisPause, await activityAnalysisPauseRkey(accepted), {
				startedAt: accepted,
				endedAt: AT,
			}),
		]);
	});
});

describe('pendingOffWrites', () => {
	it('space のほうが新しいスイッチは書き直さず、古いものと無いものだけ OFF にする', async () => {
		const accepted = '2026-12-24T10:00:00.000Z';
		const existing = [
			view(PRIVATE.featureSwitch, 'radio', {
				enabled: true,
				updatedAt: '2026-12-24T11:00:00.000Z',
			}),
			view(PRIVATE.featureSwitch, 'postAssist', {
				enabled: true,
				updatedAt: '2026-12-24T09:00:00.000Z',
			}),
		];
		const writes = await pendingOffWrites(
			[
				{ feature: 'radio', at: accepted },
				{ feature: 'postAssist', at: accepted },
				{ feature: 'autoReaction', at: accepted },
			],
			existing,
		);
		expect(writes.map((write) => [write.rkey, write.value.enabled])).toEqual([
			['postAssist', false],
			['autoReaction', false],
		]);
	});

	it('受け付けたアクティビティ解析の OFF は、その時刻を含む期間が無いときだけ書く', async () => {
		const accepted = '2026-12-24T10:00:00.000Z';
		const pending = [{ feature: 'activityAnalysis' as const, at: accepted }];
		expect(await pendingOffWrites(pending, [])).toEqual([
			record(PRIVATE.activityAnalysisPause, await activityAnalysisPauseRkey(accepted), {
				startedAt: accepted,
			}),
		]);
		const covering = view(PRIVATE.activityAnalysisPause, 'x', {
			startedAt: '2026-12-24T09:00:00.000Z',
		});
		expect(await pendingOffWrites(pending, [covering])).toEqual([]);
	});
});

describe('settingsMirrorWrites', () => {
	it('設定のコレクションだけを書き出しにそろえ、ほかのデータは消さない', () => {
		const desired = [record(PRIVATE.featureSwitch, 'radio', { enabled: false, updatedAt: AT })];
		const existing = [
			view(PRIVATE.featureSwitch, 'videoSelection', { enabled: false, updatedAt: AT }),
			view(PRIVATE.mute, 'm', { subjectType: 'actor', subject: 'did:plc:x', createdAt: AT }),
		];
		expect(settingsMirrorWrites(desired, existing)).toEqual([
			{ op: 'create', ...desired[0] },
			{ op: 'delete', collection: PRIVATE.featureSwitch, rkey: 'videoSelection' },
		]);
	});
});
