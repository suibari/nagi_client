import { afterEach, describe, expect, it, vi } from 'vitest';
import { cidOf, placeRecords, recordOf, subjectOf } from '../../../scripts/announcement-record.mjs';

const base = { id: 'a', publishedAt: '2026-12-17T00:00:00+09:00' };
const item = { ...base, subject: subjectOf(base) };

/** 運営者の PDS の代わり。 */
function pds(existing?: string) {
	const calls: { method: string; body?: Record<string, unknown> }[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: string, init?: RequestInit) => {
			if (input.startsWith('https://plc.directory/'))
				return Response.json({
					service: [{ id: '#atproto_pds', serviceEndpoint: 'https://pds.example' }],
				});
			const method = new URL(input).pathname.split('/').pop()!;
			const body = init?.body ? JSON.parse(String(init.body)) : undefined;
			calls.push({ method, body });
			if (method.endsWith('getRecord'))
				return existing
					? Response.json({ cid: existing })
					: Response.json({ error: 'RecordNotFound' }, { status: 400 });
			if (method.endsWith('createSession')) return Response.json({ accessJwt: 'token' });
			return Response.json({ cid: cidOf(body.record) });
		}),
	);
	return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('リアクション対象のレコード（UI-21）', () => {
	it('CID が、実在の PDS の計算と同じになる', () => {
		expect(
			cidOf({
				$type: 'app.bsky.graph.follow',
				subject: 'did:plc:5ht4k6dk6gyjkfaylsbuw6ep',
				createdAt: '2026-12-15T19:35:27.338Z',
			}),
		).toBe('bafyreiavipyrmnegnzvrttemqdkivrmkn6a3pg3e6vnwdhdp7h3i4pa5hi');
	});

	it('まだ無いレコードだけを置く', async () => {
		const calls = pds();
		await placeRecords([item, { ...item, id: 'b', withdrawn: true }], 'secret');
		const puts = calls.filter(({ method }) => method.endsWith('putRecord'));
		expect(puts).toHaveLength(1);
		expect(puts[0].body).toMatchObject({ rkey: 'a', record: recordOf(item), swapRecord: null });
	});

	it('置いてあれば、ログインも書き込みもしない', async () => {
		const calls = pds(item.subject.cid);
		await placeRecords([item], undefined);
		expect(calls.map(({ method }) => method)).toEqual(['com.atproto.repo.getRecord']);
	});

	it('お知らせが無ければ通信しない', async () => {
		const calls = pds();
		await placeRecords([], undefined);
		expect(calls).toEqual([]);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('参照が違うとき、パスワードが無いときは、置かずに失敗する', async () => {
		const calls = pds();
		await expect(placeRecords([base], 'secret')).rejects.toThrow('subject');
		await expect(placeRecords([item], undefined)).rejects.toThrow('NAGI_OPERATOR_APP_PASSWORD');
		expect(calls.some(({ method }) => method.endsWith('putRecord'))).toBe(false);
	});

	it('中身の違うレコードがあれば、上書きせずに失敗する', async () => {
		const calls = pds('bafyreiother');
		await expect(placeRecords([item], 'secret')).rejects.toThrow('CID');
		expect(calls.some(({ method }) => method.endsWith('putRecord'))).toBe(false);
	});
});
