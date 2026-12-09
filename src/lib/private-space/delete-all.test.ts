import { afterEach, describe, expect, it, vi } from 'vitest';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { deleteAllPrivateSpaceRecords, planPrivateSpaceDeletion } from './delete-all';
import { PRIVATE } from './records';

const getPrivateSpaceStatus = vi.hoisted(() => vi.fn());
const hasPrivateSpaceScope = vi.hoisted(() => vi.fn());
vi.mock('$lib/api/appview', () => ({ getPrivateSpaceStatus }));
vi.mock('$lib/optin/scope-optin', () => ({ hasPrivateSpaceScope }));

const SPACE = 'at:space/did:plc:owner/com.suibari.nagi.private/self';

type Stored = { collection: string; rkey: string };

/** space の listRecords・applyWrites だけを持つ PDS。 */
function pds(initial: Stored[], options: { listError?: Response; keep?: boolean } = {}) {
	let records = [...initial];
	const writes: unknown[] = [];
	const fetchHandler = vi.fn(async (path: string, init?: RequestInit) => {
		if (path.startsWith('/xrpc/com.atproto.space.listRecords')) {
			if (options.listError) return options.listError.clone();
			const query = new URLSearchParams(path.split('?')[1]);
			expect(query.get('collection')).toBeNull();
			return Response.json({
				records: records.map((r) => ({ ...r, cid: 'c', value: {} })),
			});
		}
		if (path === '/xrpc/com.atproto.space.applyWrites') {
			const body = JSON.parse(String(init?.body)) as { writes: Stored[] };
			writes.push(...body.writes);
			if (!options.keep)
				records = records.filter(
					(r) => !body.writes.some((w) => w.collection === r.collection && w.rkey === r.rkey),
				);
			return Response.json({});
		}
		return new Response('{}', { status: 500 });
	});
	const oauth = { did: 'did:plc:owner', fetchHandler } as unknown as OAuthSession;
	return { oauth, fetchHandler, writes };
}

afterEach(() => {
	session.set(null);
	getPrivateSpaceStatus.mockReset();
	hasPrivateSpaceScope.mockReset();
});

describe('planPrivateSpaceDeletion (PROFILE-10)', () => {
	it('保存先の記録が無ければ space に触れない', async () => {
		const { oauth } = pds([]);
		session.set(oauth);
		getPrivateSpaceStatus.mockResolvedValue({ enabled: true, storage: 'appview' });
		await expect(planPrivateSpaceDeletion(oauth)).resolves.toBe('none');
		expect(hasPrivateSpaceScope).not.toHaveBeenCalled();
	});

	it('Nagi に戻した人も、権限があれば消す', async () => {
		const { oauth } = pds([]);
		session.set(oauth);
		getPrivateSpaceStatus.mockResolvedValue({ enabled: true, storage: 'appview', space: SPACE });
		hasPrivateSpaceScope.mockResolvedValue(true);
		await expect(planPrivateSpaceDeletion(oauth)).resolves.toBe('delete');
	});

	it('データがありうるのに権限が無ければ再認可', async () => {
		const { oauth } = pds([]);
		session.set(oauth);
		getPrivateSpaceStatus.mockResolvedValue({ enabled: true, storage: 'space', space: SPACE });
		hasPrivateSpaceScope.mockResolvedValue(false);
		await expect(planPrivateSpaceDeletion(oauth)).resolves.toBe('reauth');
	});

	it('保存先を読めなければ例外にして削除を始めさせない', async () => {
		const { oauth } = pds([]);
		session.set(oauth);
		getPrivateSpaceStatus.mockRejectedValue(new Error('offline'));
		await expect(planPrivateSpaceDeletion(oauth)).rejects.toThrow('offline');
	});
});

describe('deleteAllPrivateSpaceRecords (PROFILE-10)', () => {
	it('コレクションを問わず本人のレコードをすべて消す', async () => {
		const stored = [
			{ collection: PRIVATE.mute, rkey: 'm1' },
			{ collection: PRIVATE.reaction, rkey: 'r1' },
			{ collection: PRIVATE.draft, rkey: 'd1' },
			{ collection: 'com.suibari.nagi.private.retired', rkey: 'x1' },
		];
		const { oauth, writes } = pds(stored);
		await deleteAllPrivateSpaceRecords(oauth);
		expect(writes).toEqual(
			stored.map((r) => ({ $type: 'com.atproto.space.applyWrites#delete', ...r })),
		);
	});

	it('space が無ければ何もしない', async () => {
		const { oauth, writes } = pds([], {
			listError: Response.json({ error: 'SpaceNotFound', message: 'no space' }, { status: 400 }),
		});
		await deleteAllPrivateSpaceRecords(oauth);
		expect(writes).toEqual([]);
	});

	it('権限不足は失敗として返す', async () => {
		const { oauth } = pds([], {
			listError: Response.json({ error: 'Forbidden', message: 'scope' }, { status: 403 }),
		});
		await expect(deleteAllPrivateSpaceRecords(oauth)).rejects.toMatchObject({ status: 403 });
	});

	it('消した後に残っていれば失敗にする', async () => {
		const { oauth } = pds([{ collection: PRIVATE.mute, rkey: 'm1' }], { keep: true });
		await expect(deleteAllPrivateSpaceRecords(oauth)).rejects.toThrow(/could not be deleted/);
	});
});
