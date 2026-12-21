import { afterEach, describe, expect, it, vi } from 'vitest';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { mirrorWrites } from './pds';
import { PRIVATE, parsePrivateRecordUri, privateRecordUri, reactionRkey, record } from './records';
import { ReactionMigratingError, sendReaction, withdrawReaction } from './reactions';
import { privateStorage } from './state.svelte';
import { describeFailure } from '$lib/errors/failure-message';

const createReaction = vi.hoisted(() => vi.fn());
const deletePublicRecord = vi.hoisted(() => vi.fn());
vi.mock('$lib/atproto/records', () => ({ createReaction, deleteRecord: deletePublicRecord }));

const SUBJECT = { uri: 'at://did:plc:alice/com.suibari.nagi.post/3abc', cid: 'bafy-subject' };

function account(name = 'owner') {
	const fetchHandler = vi.fn<(path: string, options?: RequestInit) => Promise<Response>>(
		async (path) => {
			if (path.includes('getDelegationToken')) return Response.json({ token: 'test-placeholder' });
			if (path.includes('syncPrivateSpace'))
				return Response.json({ storage: 'space', enabled: true });
			if (path.includes('getPrivateSpaceStatus'))
				return Response.json({ storage: 'appview', enabled: true });
			return Response.json({});
		},
	);
	const oauth = { did: `did:plc:${name}`, fetchHandler } as unknown as OAuthSession;
	// 開発設定の AppView 呼び出しは fetchHandler でなく同一オリジンの fetch を通る。
	vi.stubGlobal('fetch', (path: string, options?: RequestInit) => fetchHandler(path, options));
	return { oauth, fetchHandler };
}

const paths = (fetchHandler: ReturnType<typeof account>['fetchHandler']) =>
	fetchHandler.mock.calls.map(([path]) => path);

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (key: string) => storage.get(key) ?? null,
	setItem: (key: string, value: string) => void storage.set(key, value),
	removeItem: (key: string) => void storage.delete(key),
	clear: () => storage.clear(),
});

afterEach(() => {
	session.set(null);
	privateStorage.clear();
	createReaction.mockReset();
	deletePublicRecord.mockReset();
	localStorage.clear();
});

describe('reaction rkey and URI', () => {
	// AppView の privateSpace/rkeys.ts と同じ値にすること（design「rkeyは対象と絵文字から決める」）。
	it('対象と絵文字のキーから SHA-256 で決まる', async () => {
		expect(await reactionRkey(SUBJECT.uri, '🌸')).toBe(
			'db0021306b4e6f7fa672eb19a42bb8b4b629cf04b230c2214d0df4f41bd678f6',
		);
		expect(
			await reactionRkey(SUBJECT.uri, 'at://did:plc:maker/blue.moji.collection.item/nagi'),
		).toBe('dc3042b30f86552194116a168b76500ca2b2f0abcec3bd627fbcea7eb160c7af');
	});

	it('space の URI を組み立てて読み戻せる', () => {
		const uri = privateRecordUri('did:plc:owner', PRIVATE.reaction, 'abc');
		expect(uri).toBe(
			'at:space/did:plc:owner/com.suibari.nagi.private/self/did:plc:owner/com.suibari.nagi.private.reaction/abc',
		);
		expect(parsePrivateRecordUri(uri, 'did:plc:owner')).toEqual({
			collection: PRIVATE.reaction,
			rkey: 'abc',
		});
		expect(parsePrivateRecordUri(uri, 'did:plc:other')).toBeUndefined();
		expect(parsePrivateRecordUri(SUBJECT.uri, 'did:plc:owner')).toBeUndefined();
	});
});

describe('migration keeps reactions', () => {
	it('書き出しに無くてもリアクションは消さない', () => {
		const writes = mirrorWrites(
			[record(PRIVATE.mute, 'm1', { subject: 'did:plc:x' })],
			[
				{ collection: PRIVATE.reaction, rkey: 'r1' },
				{ collection: PRIVATE.bookmark, rkey: 'b1' },
			],
		);
		expect(writes).toContainEqual({ op: 'delete', collection: PRIVATE.bookmark, rkey: 'b1' });
		expect(writes).not.toContainEqual(expect.objectContaining({ collection: PRIVATE.reaction }));
	});
});

describe('sendReaction (FEED-13)', () => {
	it('保存先が自分の PDS なら space へ書き、公開 repo へは書かない', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		const { uri } = await sendReaction(SUBJECT, '🌸');
		expect(createReaction).not.toHaveBeenCalled();
		expect(paths(owner.fetchHandler)).toContain('/xrpc/com.atproto.space.putRecord');
		expect(paths(owner.fetchHandler).some((p) => p.includes('com.atproto.repo.'))).toBe(false);
		expect(paths(owner.fetchHandler)).toContain('/xrpc/com.suibari.nagi.syncPrivateSpace');
		expect(uri).toMatch(/^at:space\/did:plc:owner\/.*\/com\.suibari\.nagi\.private\.reaction\//);
	});

	it('保存先が Nagi なら公開 repo へ書く', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'appview', enabled: true });
		createReaction.mockResolvedValue({ data: { uri: 'at://did:plc:owner/x/1', cid: 'c' } });
		expect(await sendReaction(SUBJECT, '🌸')).toEqual({ uri: 'at://did:plc:owner/x/1' });
		expect(paths(owner.fetchHandler).some((p) => p.includes('com.atproto.space.'))).toBe(false);
	});

	it('移行中は送らない', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'migrating', enabled: true });
		await expect(sendReaction(SUBJECT, '🌸')).rejects.toBeInstanceOf(ReactionMigratingError);
		expect(createReaction).not.toHaveBeenCalled();
	});

	it('space の権限が無ければ公開へ逃がさず再認可へ案内する', async () => {
		const owner = account();
		owner.fetchHandler.mockImplementation(async () =>
			Response.json({ error: 'ScopeMissingError' }, { status: 403 }),
		);
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		await expect(sendReaction(SUBJECT, '🌸')).rejects.toThrow();
		expect(createReaction).not.toHaveBeenCalled();
		expect(privateStorage.needsReauth).toBe(true);
	});

	it.each([false, true])(
		'保存先を読めなければ、この端末の移行記録（%s）にかかわらず公開へ書かない',
		async (remembered) => {
			const owner = account();
			owner.fetchHandler.mockImplementation(async () => new Response('', { status: 503 }));
			if (remembered)
				localStorage.setItem('nagi-private-space-accounts', JSON.stringify([owner.oauth.did]));
			session.set(owner.oauth);
			await expect(sendReaction(SUBJECT, '🌸')).rejects.toThrow(
				'Private storage status is unavailable',
			);
			expect(createReaction).not.toHaveBeenCalled();
		},
	);

	it('保存先をまだ読んでいなければ読んでから決める', async () => {
		const owner = account();
		session.set(owner.oauth);
		createReaction.mockResolvedValue({ data: { uri: 'at://did:plc:owner/x/1', cid: 'c' } });
		await sendReaction(SUBJECT, '🌸');
		expect(paths(owner.fetchHandler)[0]).toContain('getPrivateSpaceStatus');
		expect(createReaction).toHaveBeenCalled();
	});

	it('保存先を確かめられなければ、その理由で失敗を分類できる（UI-24）', async () => {
		const owner = account();
		owner.fetchHandler.mockImplementation(async (path) =>
			path.includes('getPrivateSpaceStatus')
				? Response.json({ error: 'UpstreamFailure' }, { status: 502 })
				: Response.json({}),
		);
		session.set(owner.oauth);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const error = await sendReaction(SUBJECT, '🌸').catch((cause: unknown) => cause);
		expect(createReaction).not.toHaveBeenCalled();
		expect(describeFailure(error, 'リアクションできませんでした。').message).toBe(
			'リアクションできませんでした。Nagiのサーバーに接続できないため、時間をおいて、もう一度お試しください。',
		);
	});
});

describe('withdrawReaction (FEED-14)', () => {
	it('移行前の公開リアクションは公開 repo から消す', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		await withdrawReaction('at://did:plc:owner/com.suibari.nagi.reaction/3old');
		expect(deletePublicRecord).toHaveBeenCalledWith('com.suibari.nagi.reaction', '3old');
		expect(paths(owner.fetchHandler).some((p) => p.includes('com.atproto.space.'))).toBe(false);
	});

	it('Nagi に戻した後も space のリアクションは space から消して取り込ませる', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'appview', enabled: true });
		await withdrawReaction(privateRecordUri(owner.oauth.did, PRIVATE.reaction, 'r1'));
		expect(deletePublicRecord).not.toHaveBeenCalled();
		expect(paths(owner.fetchHandler)).toContain('/xrpc/com.atproto.space.deleteRecord');
		expect(paths(owner.fetchHandler)).toContain('/xrpc/com.suibari.nagi.syncPrivateSpace');
	});
});
