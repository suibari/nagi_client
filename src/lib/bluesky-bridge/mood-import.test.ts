import { describe, expect, it, vi } from 'vitest';
import { canStartImport, importRetryAfter, isImportActive, localDateKey } from './mood-import';

vi.mock('$lib/oauth/session.svelte', () => ({ session: { subscribe: () => () => {} } }));
vi.mock('$lib/optin/scope-optin', () => ({ grantedOptIns: vi.fn() }));
const { ApiRequestError, isNotImplementedError } = await import('$lib/api/appview');
const { classifyBridgeError } = await import('./actions');

const now = new Date('2026-12-09T10:00:00.000Z');

describe('取り込みの状態（API-22）', () => {
	it('取得待ちと採点中だけを進行中とみなす', () => {
		expect(isImportActive('queued')).toBe(true);
		expect(isImportActive('scoring')).toBe(true);
		for (const state of ['none', 'done', 'insufficient', 'failed', 'canceled'] as const)
			expect(isImportActive(state)).toBe(false);
	});

	it('完了・進行中は開始できず、作り直すには削除が要る', () => {
		expect(canStartImport({ state: 'none' }, now)).toBe(true);
		expect(canStartImport({ state: 'done' }, now)).toBe(false);
		expect(canStartImport({ state: 'scoring' }, now)).toBe(false);
		expect(canStartImport(undefined, now)).toBe(false);
	});

	it('再開の間隔（retryAfter）が先なら開始できない', () => {
		const later = { state: 'failed' as const, retryAfter: '2026-12-09T15:00:00.000Z' };
		expect(canStartImport(later, now)).toBe(false);
		expect(importRetryAfter(later, now)?.toISOString()).toBe('2026-12-09T15:00:00.000Z');
		const past = { state: 'canceled' as const, retryAfter: '2026-12-09T09:00:00.000Z' };
		expect(canStartImport(past, now)).toBe(true);
		expect(importRetryAfter({ retryAfter: 'not a date' }, now)).toBeUndefined();
	});

	it('期間は端末の暦の日付にする', () => {
		expect(localDateKey(undefined)).toBeUndefined();
		expect(localDateKey('2026-09-10T12:00:00.000Z')).toMatch(/^2026-09-1[01]$/);
	});
});

describe('エラーの分類', () => {
	it('サーバの snake_case のエラーを見分け、not_registered を再認可と混同しない', () => {
		expect(classifyBridgeError(new ApiRequestError(403, 'not_registered', 'x'))).toBe(
			'not_registered',
		);
		expect(classifyBridgeError(new ApiRequestError(429, 'rate_limited', 'x'))).toBe('rate_limited');
		expect(classifyBridgeError(new ApiRequestError(429, 'queue_full', 'x'))).toBe('queue_full');
		expect(classifyBridgeError(new ApiRequestError(409, 'activity_analysis_paused', 'x'))).toBe(
			'activity_analysis_paused',
		);
		expect(classifyBridgeError(new ApiRequestError(403, 'ScopeMissingError', 'x'))).toBe('auth');
		expect(classifyBridgeError(new ApiRequestError(404, 'not_found', 'x'))).toBe('unavailable');
		expect(classifyBridgeError(new Error('network'))).toBe('other');
	});

	it('実在するAPIの 404（actor_not_found など）は未実装とみなさない', () => {
		expect(isNotImplementedError(new ApiRequestError(404, 'not_found', 'x'))).toBe(true);
		expect(isNotImplementedError(new ApiRequestError(501, undefined, 'x'))).toBe(true);
		expect(isNotImplementedError(new ApiRequestError(404, 'actor_not_found', 'x'))).toBe(false);
	});
});
