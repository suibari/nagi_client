import { describe, expect, it, vi } from 'vitest';
import { BASE_SCOPE, FULL_SCOPE, PRIVATE_SPACE_SCOPE, buildScope } from '$lib/oauth/client';
import { grantsPrivateSpace } from '$lib/optin/scope-optin';
import { isStaleMigration, runMigration, STALE_MIGRATION_MS, type MigrationDeps } from './migrate';
import { SpaceCallError, classifySupport, mirrorWrites } from './pds';
import {
	PRIVATE,
	bookmarkRkey,
	listMemberRkey,
	muteRkey,
	privateSpaceUri,
	record,
} from './records';
import { preferenceRecords, splitPreferences } from './writes';
import type { PreferencesView } from '$lib/api/types';

const DID = 'did:plc:owner';

describe('rkey', () => {
	// AppView（bsky-affirmative-bot の privateSpace/rkeys.ts）と同じ値になること。食い違うと取り込みで弾かれる。
	it('AppView と同じ SHA-256 の小文字16進になる', async () => {
		expect(await muteRkey('actor', 'did:plc:noisy')).toBe(
			'49bd07cfd5db8c6f672bf6596e6162b55ade9cc6caaae09e425318eb5499b104',
		);
		expect(await muteRkey('tag', 'ネタバレ')).toBe(
			'c7212a7f03c05c6b05d988b74c4ee85d18c122fdf8eea6d8b4d2bd31d1dfbe39',
		);
		expect(await listMemberRkey('did:plc:friend')).toBe(
			'aef62474139955718478887040fcaee0f2e7121bb4bb7441e92a79a167fe06f4',
		);
		expect(await bookmarkRkey('at://did:plc:alice/com.suibari.nagi.post/3abc')).toBe(
			'5841ecf04404c908773eb46fe02a5fb2980c4a1b3660899859c990b4ae12f6ea',
		);
	});

	it('space の URI は本人の DID を authority にする', () => {
		expect(privateSpaceUri(DID)).toBe(`at:space/${DID}/com.suibari.nagi.private/self`);
	});
});

describe('space の権限（AUTH-09）', () => {
	it('移行を選んだときだけ要求し、client metadata の最大集合には含める', () => {
		expect(BASE_SCOPE.split(' ')).not.toContain(PRIVATE_SPACE_SCOPE);
		expect(buildScope({ privateSpace: true }).split(' ')).toContain(PRIVATE_SPACE_SCOPE);
		expect(FULL_SCOPE.split(' ')).toContain(PRIVATE_SPACE_SCOPE);
	});

	it('PDS が展開した付与済みの scope を読み、作成には manage=create を求める', () => {
		const expanded = `atproto space:com.suibari.nagi.private?authority=${DID}&collection=${PRIVATE.mute}&manage=create`;
		expect(grantsPrivateSpace(expanded)).toBe(true);
		expect(grantsPrivateSpace(expanded, { manage: true })).toBe(true);
		const writeOnly = `atproto space:com.suibari.nagi.private?authority=${DID}&collection=${PRIVATE.mute}`;
		expect(grantsPrivateSpace(writeOnly)).toBe(true);
		expect(grantsPrivateSpace(writeOnly, { manage: true })).toBe(false);
		expect(grantsPrivateSpace('atproto space:com.example.other')).toBe(false);
	});
});

describe('PDS の対応の判定', () => {
	it('権限不足の403は対応、知らないメソッドは未対応、それ以外は確かめられない', () => {
		expect(classifySupport(new SpaceCallError(403, 'ScopeMissingError', ''))).toBe('supported');
		expect(classifySupport(new SpaceCallError(501, 'MethodNotImplemented', ''))).toBe(
			'unsupported',
		);
		expect(classifySupport(new SpaceCallError(400, 'XRPCNotSupported', ''))).toBe('unsupported');
		expect(classifySupport(new SpaceCallError(404, undefined, ''))).toBe('unsupported');
		expect(classifySupport(new SpaceCallError(502, 'UpstreamFailure', ''))).toBe('unknown');
		expect(classifySupport(new TypeError('Failed to fetch'))).toBe('unknown');
	});
});

describe('移行の書き込み', () => {
	it('space の中身を書き出しと一致させる（作成・更新・削除）', () => {
		const desired = [
			record(PRIVATE.mute, 'a', { subject: 'x' }),
			record(PRIVATE.tagFavorites, 'self', { tags: [] }),
		];
		const writes = mirrorWrites(desired, [
			{ collection: PRIVATE.tagFavorites, rkey: 'self' },
			{ collection: PRIVATE.mute, rkey: 'stale' },
		]);
		expect(writes.map((w) => `${w.op}:${w.collection}/${w.rkey}`)).toEqual([
			`create:${PRIVATE.mute}/a`,
			`update:${PRIVATE.tagFavorites}/self`,
			`delete:${PRIVATE.mute}/stale`,
		]);
	});
});

function deps(overrides: Partial<MigrationDeps> = {}): MigrationDeps {
	return {
		begin: vi.fn(async () => ({ enabled: true, storage: 'migrating' as const })),
		ensureSpace: vi.fn(async () => undefined),
		exportRecords: vi.fn(async () => [record(PRIVATE.mute, 'a', {})]),
		listExisting: vi.fn(async () => []),
		applyWrites: vi.fn(async () => undefined),
		delegationToken: vi.fn(async () => 'token'),
		complete: vi.fn(async () => ({ enabled: true, storage: 'space' as const, mismatched: 0 })),
		abort: vi.fn(async () => ({ enabled: true, storage: 'appview' as const })),
		...overrides,
	};
}

describe('移行の手順（PREF-05）', () => {
	it('照合が一致したら移行済みになり、戻さない', async () => {
		const d = deps();
		const steps: string[] = [];
		const result = await runMigration(DID, d, (step) => steps.push(step));
		expect(result.result).toBe('migrated');
		expect(d.begin).toHaveBeenCalledWith(privateSpaceUri(DID));
		expect(d.abort).not.toHaveBeenCalled();
		expect(steps).toEqual(['preparing', 'writing', 'verifying']);
	});

	it('食い違えば1回だけ書き直し、2回目で一致すれば移行済み', async () => {
		const complete = vi
			.fn()
			.mockResolvedValueOnce({ enabled: true, storage: 'migrating', mismatched: 1 })
			.mockResolvedValueOnce({ enabled: true, storage: 'space', mismatched: 0 });
		const d = deps({ complete });
		const result = await runMigration(DID, d);
		expect(result.result).toBe('migrated');
		expect(d.applyWrites).toHaveBeenCalledTimes(2);
	});

	it('2回続けて食い違えば Nagi 保存へ戻す', async () => {
		const d = deps({
			complete: vi.fn(async () => ({
				enabled: true,
				storage: 'migrating' as const,
				mismatched: 2,
			})),
		});
		const result = await runMigration(DID, d);
		expect(result.result).toBe('reverted');
		expect(d.complete).toHaveBeenCalledTimes(2);
		expect(d.abort).toHaveBeenCalledTimes(1);
	});

	it('途中で失敗しても Nagi 保存へ戻す', async () => {
		const d = deps({ applyWrites: vi.fn(async () => Promise.reject(new Error('network'))) });
		const result = await runMigration(DID, d);
		expect(result.result).toBe('reverted');
		expect(d.abort).toHaveBeenCalledTimes(1);
	});

	it('始める前に失敗したら、戻す操作はしない', async () => {
		const d = deps({ begin: vi.fn(async () => Promise.reject(new Error('404'))) });
		expect((await runMigration(DID, d)).result).toBe('reverted');
		expect(d.abort).not.toHaveBeenCalled();
	});

	it('10分たっても移行中なら中断されたとみなす', () => {
		const now = Date.parse('2026-12-01T00:10:00Z');
		const started = (ms: number) => ({
			enabled: true,
			storage: 'migrating' as const,
			changedAt: new Date(now - ms).toISOString(),
		});
		expect(isStaleMigration(started(STALE_MIGRATION_MS), now)).toBe(true);
		expect(isStaleMigration(started(60_000), now)).toBe(false);
		expect(isStaleMigration({ enabled: true, storage: 'space' }, now)).toBe(false);
	});
});

describe('設定の保存（PREF-07）', () => {
	it('space へ移る項目と AppView に残る項目を分ける', () => {
		const { moved, rest } = splitPreferences({
			readPositions: [],
			preferredName: 'すいぱり',
			detectedTimezone: 'Asia/Tokyo',
			feedTabs: [],
			feedTabsUpdatedAt: '2026-12-01T00:00:00Z',
			diaryDay: { startHour: 23 },
		});
		expect(Object.keys(moved).sort()).toEqual(['diaryDay', 'feedTabs', 'feedTabsUpdatedAt']);
		expect(Object.keys(rest).sort()).toEqual([
			'detectedTimezone',
			'preferredName',
			'readPositions',
		]);
	});

	it('保存済みより古い更新は書かず、日記の区切りは送った項目だけを変える', () => {
		const stored = {
			feedTabsUpdatedAt: '2026-12-01T00:00:00.000Z',
			diaryDay: {
				manualTimezone: 'Asia/Tokyo',
				startHour: 22,
				current: { timezone: 'Asia/Tokyo', startHour: 22 },
			},
		} as unknown as PreferencesView;
		const at = '2026-12-01T01:00:00.000Z';
		const writes = preferenceRecords(
			{
				feedTabs: [{ id: 'global', kind: 'global' }] as never,
				feedTabsUpdatedAt: '2026-11-30T00:00:00.000Z',
				tagFavorites: ['#Diary'],
				tagFavoritesUpdatedAt: at,
				diaryDay: { startHour: 23 },
			},
			stored,
			at,
		);
		expect(writes.map((w) => w.collection)).toEqual([PRIVATE.tagFavorites, PRIVATE.diaryDay]);
		expect(writes[0].value.tags).toEqual(['diary']);
		expect(writes[1].value).toMatchObject({ timezone: 'Asia/Tokyo', startHour: 23 });
		const backToAuto = preferenceRecords({ diaryDay: { timezone: null } }, stored, at);
		expect(backToAuto[0].value.timezone).toBeUndefined();
	});
});

describe('第2段: こっそり投稿と下書きの画像', () => {
	it('移し直しの差分で、space のこっそり投稿を消さない（POST-13）', () => {
		const writes = mirrorWrites(
			[record(PRIVATE.mute, 'a', {})],
			[
				{ collection: PRIVATE.kossoriPost, rkey: 'Abc_def-12345678' },
				{ collection: PRIVATE.mute, rkey: 'stale' },
			],
		);
		expect(writes.map((w) => `${w.op}:${w.collection}/${w.rkey}`)).toEqual([
			`create:${PRIVATE.mute}/a`,
			`delete:${PRIVATE.mute}/stale`,
		]);
	});

	it('下書きの保存済み判定は、画像の ALT と CW の変更も拾う（POST-14）', async () => {
		const { draftContentKey } = await import('$lib/drafts/content');
		const base = { text: 'x', mentions: [], emojis: [], linkCards: [], dismissedUrls: [] };
		const one = draftContentKey({ ...base, images: [{ alt: 'ねこ' }] });
		expect(draftContentKey({ ...base, images: [{ alt: 'ねこ' }] })).toBe(one);
		expect(draftContentKey({ ...base, images: [{ alt: 'いぬ' }] })).not.toBe(one);
		expect(draftContentKey({ ...base, images: [{ alt: 'ねこ', contentWarning: true }] })).not.toBe(
			one,
		);
		// 画像を持たない下書き（AppView の下書き）は、今までと同じ鍵になる。
		expect(draftContentKey(base)).toBe(draftContentKey({ ...base, images: [] }));
	});
});
