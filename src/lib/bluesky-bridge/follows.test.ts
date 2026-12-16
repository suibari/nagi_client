import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActorView } from '$lib/api/types';
import type { RepoRecord } from '$lib/atproto/pds';
import {
	FOLLOW_COLLECTION,
	findNagiCandidates,
	importMembers,
	initialSelection,
	readFollowDids,
	toggleSelection,
} from './follows';

vi.mock('$lib/api/appview', () => ({ GET_PROFILES_LIMIT: 100, getProfiles: vi.fn() }));
vi.mock('$lib/atproto/pds', () => ({ listRecords: vi.fn() }));

const follow = (subject: unknown): RepoRecord => ({
	uri: `at://did:plc:me/${FOLLOW_COLLECTION}/${String(subject)}`,
	value: { $type: FOLLOW_COLLECTION, subject, createdAt: '2026-12-01T00:00:00.000Z' },
});
const actor = (did: string, over: Partial<ActorView> = {}): ActorView => ({
	did,
	handle: `${did.slice(8)}.example`,
	...over,
});

describe('readFollowDids', () => {
	it('本人PDSのフォローを新しい順に、重複と不正な値を除いて読む', async () => {
		const pages = [
			{ records: [follow('did:plc:a'), follow('did:plc:b'), follow(42)], cursor: 'c1' },
			{ records: [follow('did:plc:a'), follow('not-a-did'), follow('did:plc:c')] },
		];
		const list = vi.fn(async () => pages.shift()!);
		expect(await readFollowDids('did:plc:me', { list })).toEqual([
			'did:plc:a',
			'did:plc:b',
			'did:plc:c',
		]);
		expect(list).toHaveBeenNthCalledWith(1, 'did:plc:me', FOLLOW_COLLECTION, {
			limit: 100,
			cursor: undefined,
		});
		expect(list).toHaveBeenNthCalledWith(2, 'did:plc:me', FOLLOW_COLLECTION, {
			limit: 100,
			cursor: 'c1',
		});
	});

	it('上限の件数で読むのをやめる', async () => {
		let page = 0;
		const list = vi.fn(async (_did: string, _c: string, opts: { limit?: number } = {}) => ({
			records: Array.from({ length: opts.limit ?? 0 }, (_, i) => follow(`did:plc:${page}-${i}`)),
			cursor: `c${++page}`,
		}));
		const dids = await readFollowDids('did:plc:me', { list, max: 250 });
		expect(dids).toHaveLength(250);
		expect(list.mock.calls.map((call) => call[2]?.limit)).toEqual([100, 100, 50]);
	});
});

describe('findNagiCandidates', () => {
	it('Nagi利用者だけを、フォローの順のまま返し、除外とbotたんを外す', async () => {
		const lookup = vi.fn(async (dids: string[]) => ({
			actors: [
				actor('did:plc:c'),
				actor('did:plc:bot', { isBot: true }),
				actor('did:plc:a'),
				...(dids.includes('did:plc:muted') ? [actor('did:plc:muted')] : []),
			].filter((value) => dids.includes(value.did)),
		}));
		const exclude = (did: string) => did === 'did:plc:me' || did === 'did:plc:member';
		const result = await findNagiCandidates(
			['did:plc:a', 'did:plc:me', 'did:plc:member', 'did:plc:b', 'did:plc:bot', 'did:plc:c'],
			exclude,
			lookup,
		);
		expect(result.map((value) => value.did)).toEqual(['did:plc:a', 'did:plc:c']);
		// 除外した相手は照会にも送らない。
		expect(lookup.mock.calls[0][0]).not.toContain('did:plc:me');
		expect(lookup.mock.calls[0][0]).not.toContain('did:plc:member');
	});

	it('100件ずつ照会する', async () => {
		const lookup = vi.fn(async () => ({ actors: [] }));
		const dids = Array.from({ length: 230 }, (_, i) => `did:plc:${i}`);
		await findNagiCandidates(dids, () => false, lookup);
		expect(lookup.mock.calls.map((call) => (call as unknown as [string[]])[0].length)).toEqual([
			100, 100, 30,
		]);
	});
});

describe('選択', () => {
	const candidates = Array.from({ length: 30 }, (_, i) => actor(`did:plc:${i}`));

	it('残り枠まで、新しくフォローした順に選ぶ', () => {
		expect(initialSelection(candidates, 10)).toEqual(
			Array.from({ length: 10 }, (_, i) => `did:plc:${i}`),
		);
		expect(initialSelection(candidates, 0)).toEqual([]);
		expect(initialSelection(candidates, -3)).toEqual([]);
	});

	it('残り枠を超えて選ばせない', () => {
		const full = ['did:plc:0', 'did:plc:1'];
		expect(toggleSelection(full, 'did:plc:2', 2)).toEqual(full);
		expect(toggleSelection(full, 'did:plc:1', 2)).toEqual(['did:plc:0']);
		expect(toggleSelection(['did:plc:0'], 'did:plc:2', 2)).toEqual(['did:plc:0', 'did:plc:2']);
	});
});

describe('importMembers', () => {
	it('失敗したらそこで止め、成功した分を返す', async () => {
		const added: string[] = [];
		const progress: number[] = [];
		const result = await importMembers(
			[actor('did:plc:a'), actor('did:plc:b'), actor('did:plc:c')],
			async (value) => {
				if (value.did === 'did:plc:b') throw new Error('full');
				added.push(value.did);
			},
			(count) => progress.push(count),
		);
		expect(result.added).toEqual(['did:plc:a']);
		expect(result.failedAt).toBe('did:plc:b');
		expect(added).toEqual(['did:plc:a']);
		expect(progress).toEqual([1]);
	});

	it('全員成功したら failedAt を持たない', async () => {
		const result = await importMembers([actor('did:plc:a')], async () => {});
		expect(result).toEqual({ added: ['did:plc:a'] });
	});
});

describe('429のとき（PROFILE-20）', () => {
	const limited = (retryAfterMs?: number) =>
		Object.assign(new Error('limited'), { status: 429, retryAfterMs });
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('フォローの読み取りは、止まったページから再開する', async () => {
		const cursors: (string | undefined)[] = [];
		let refused = false;
		const list = vi.fn(async (_did: string, _c: string, opts: { cursor?: string } = {}) => {
			cursors.push(opts.cursor);
			if (opts.cursor === 'c1' && !refused) {
				refused = true;
				throw limited(1_000);
			}
			return opts.cursor
				? { records: [follow('did:plc:b')] }
				: { records: [follow('did:plc:a')], cursor: 'c1' };
		});
		const onWaiting = vi.fn();
		const result = readFollowDids('did:plc:me', { list, onWaiting });
		await vi.runAllTimersAsync();
		expect(await result).toEqual(['did:plc:a', 'did:plc:b']);
		expect(cursors).toEqual([undefined, 'c1', 'c1']);
		expect(onWaiting.mock.calls).toEqual([[true], [false]]);
	});

	it('照会は、済んだ100件を繰り返さない', async () => {
		const sizes: number[] = [];
		const lookup = vi.fn(async (dids: string[]) => {
			sizes.push(dids.length);
			if (sizes.length === 2) throw limited();
			return { actors: [] };
		});
		const dids = Array.from({ length: 130 }, (_, i) => `did:plc:${i}`);
		const result = findNagiCandidates(dids, () => false, lookup);
		await vi.runAllTimersAsync();
		await result;
		expect(sizes).toEqual([100, 30, 30]);
	});

	it('追加は、断られた人から続ける', async () => {
		const tried: string[] = [];
		const result = importMembers(
			[actor('did:plc:a'), actor('did:plc:b'), actor('did:plc:c')],
			async ({ did }) => {
				tried.push(did);
				if (tried.length === 2) throw limited(5_000);
			},
		);
		await vi.runAllTimersAsync();
		expect(await result).toEqual({ added: ['did:plc:a', 'did:plc:b', 'did:plc:c'] });
		expect(tried).toEqual(['did:plc:a', 'did:plc:b', 'did:plc:b', 'did:plc:c']);
	});

	it('待っても断られ続けたら止め、成功した分を返す', async () => {
		const add = vi.fn(async ({ did }: ActorView) => {
			if (did === 'did:plc:b') throw limited(1_000);
		});
		const result = importMembers([actor('did:plc:a'), actor('did:plc:b')], add);
		await vi.runAllTimersAsync();
		expect(await result).toMatchObject({ added: ['did:plc:a'], failedAt: 'did:plc:b' });
		expect(add).toHaveBeenCalledTimes(1 + 4);
	});

	it('待つ間にアカウントが替わったら続けない', async () => {
		let active = true;
		const add = vi.fn(async () => {
			throw limited(1_000);
		});
		const result = importMembers([actor('did:plc:a')], add, undefined, { active: () => active });
		await vi.advanceTimersByTimeAsync(0);
		active = false;
		await vi.runAllTimersAsync();
		expect((await result).added).toEqual([]);
		expect(add).toHaveBeenCalledTimes(1);
	});
});
