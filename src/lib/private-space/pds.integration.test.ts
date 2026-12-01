import { describe, expect, it } from 'vitest';
import type { OAuthSession } from '$lib/oauth/session.svelte';
import {
	applyWrites,
	deleteRecord,
	ensureSpace,
	getDelegationToken,
	listAllRecords,
	mirrorWrites,
	probeSpaceSupport,
	putRecord,
} from './pds';
import { PRIVATE, muteRkey, privateSpaceUri, record } from './records';

/**
 * 本物の PDS（@atproto/pds 0.6.0）に対して、space の呼び出しの形を確かめる。
 * ローカルの PDS を立てて NAGI_SPACE_TEST_PDS_URL を渡したときだけ走る
 * （立て方は bsky-affirmative-bot の docs/atproto-spaces-migration.md）。
 * OAuth の代わりにパスワードのセッション（全権限）で fetchHandler を組み立てる。
 */
// @types/node を入れていないので、globalThis から読む。
const pdsUrl = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
	?.env.NAGI_SPACE_TEST_PDS_URL;

async function testSession(): Promise<OAuthSession> {
	const name = `cli${Date.now().toString(36)}`;
	const res = await fetch(`${pdsUrl}/xrpc/com.atproto.server.createAccount`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			email: `${name}@test.com`,
			handle: `${name}.test`,
			password: 'hunter2',
		}),
	});
	const account = (await res.json()) as { did: string; accessJwt: string };
	return {
		did: account.did,
		fetchHandler: (path: string, init: RequestInit = {}) =>
			fetch(`${pdsUrl}${path}`, {
				...init,
				headers: {
					...(init.headers as Record<string, string>),
					authorization: `Bearer ${account.accessJwt}`,
				},
			}),
	} as unknown as OAuthSession;
}

describe.skipIf(!pdsUrl)('PDS の space（実機）', () => {
	it('作成・差分の書き込み・一覧・上書き・削除・delegation token が通る', async () => {
		const session = await testSession();
		expect(await probeSpaceSupport(session)).toBe('supported');
		expect(await ensureSpace(session)).toBe(privateSpaceUri(session.did));
		// 2回目は SpaceAlreadyExists を成功として扱う。
		await ensureSpace(session);

		const rkey = await muteRkey('actor', 'did:plc:noisy');
		const desired = [
			record(PRIVATE.mute, rkey, {
				subjectType: 'actor',
				subject: 'did:plc:noisy',
				createdAt: new Date().toISOString(),
			}),
			record(PRIVATE.tagFavorites, 'self', { tags: ['日記'], updatedAt: new Date().toISOString() }),
		];
		await applyWrites(session, mirrorWrites(desired, await listAllRecords(session)));
		let records = await listAllRecords(session);
		expect(records.map((r) => `${r.collection}/${r.rkey}`).sort()).toEqual(
			[`${PRIVATE.mute}/${rkey}`, `${PRIVATE.tagFavorites}/self`].sort(),
		);

		// 同じ書き出しでやり直しても通る（update になる）。1件減らせば delete になる。
		await applyWrites(session, mirrorWrites(desired.slice(0, 1), await listAllRecords(session)));
		records = await listAllRecords(session);
		expect(records.map((r) => r.collection)).toEqual([PRIVATE.mute]);

		await putRecord(
			session,
			record(PRIVATE.tagFavorites, 'self', { tags: ['a'], updatedAt: new Date().toISOString() }),
		);
		await putRecord(
			session,
			record(PRIVATE.tagFavorites, 'self', { tags: ['b'], updatedAt: new Date().toISOString() }),
		);
		const tags = (await listAllRecords(session, PRIVATE.tagFavorites))[0];
		expect(tags.value.tags).toEqual(['b']);

		await deleteRecord(session, PRIVATE.mute, rkey);
		await deleteRecord(session, PRIVATE.mute, rkey);
		expect((await listAllRecords(session, PRIVATE.mute)).length).toBe(0);

		expect(typeof (await getDelegationToken(session))).toBe('string');

		// 公開 repo には何も書いていない。
		const pub = await session.fetchHandler(
			`/xrpc/com.atproto.repo.listRecords?repo=${session.did}&collection=${PRIVATE.tagFavorites}`,
		);
		expect(((await pub.json()) as { records: unknown[] }).records).toEqual([]);
	});
});
