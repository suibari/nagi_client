import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import type { RenderJob, RenderResult, Runner } from './pool.js';
import { createOgServer, KEY_HEADER } from './server.js';

const KEY = 'k'.repeat(40);
let close: (() => Promise<void>) | undefined;

afterEach(async () => {
	await close?.();
	close = undefined;
});

async function start(run: (job: RenderJob) => Promise<RenderResult>, queueMax = 4) {
	const createRunner = (): Runner => ({ run, close: async () => {} });
	const og = createOgServer(
		{ key: KEY, concurrency: 1, queueMax, deadlineMs: 1_000 },
		createRunner,
	);
	await new Promise<void>((resolve) => og.server.listen(0, '127.0.0.1', resolve));
	close = og.close;
	const { port } = og.server.address() as AddressInfo;
	return (path: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${port}${path}`, init);
}

const withKey = { headers: { [KEY_HEADER]: KEY } };
const png = (): RenderResult => ({
	status: 200,
	headers: [
		['content-type', 'image/png'],
		['cache-control', 'public, max-age=300, s-maxage=3600'],
	],
	body: new Uint8Array([137, 80, 78, 71]),
});

describe('OGサービス', () => {
	it('鍵の無い・違う要求には描かずに403を返す', async () => {
		const jobs: RenderJob[] = [];
		const request = await start(async (job) => (jobs.push(job), png()));
		expect((await request('/api/og/profile-card?did=did:plc:a')).status).toBe(403);
		const wrong = await request('/api/og/profile-card', {
			headers: { [KEY_HEADER]: 'x'.repeat(40) },
		});
		expect(wrong.status).toBe(403);
		expect((await request('/stats')).status).toBe(403);
		expect(jobs).toHaveLength(0);
	});

	it('描いた画像とヘッダーをそのまま返し、問い合わせを関数の形で渡す', async () => {
		const jobs: RenderJob[] = [];
		const request = await start(async (job) => (jobs.push(job), png()));
		const response = await request('/api/og/post-card?did=did:plc:a&rkey=abc&tag=a&tag=b', withKey);
		expect(response.status).toBe(200);
		expect(response.headers.get('cache-control')).toBe('public, max-age=300, s-maxage=3600');
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
		expect(jobs).toEqual([
			{
				card: 'post-card',
				method: 'GET',
				query: { did: 'did:plc:a', rkey: 'abc', tag: ['a', 'b'] },
			},
		]);
	});

	it('カード関数の既定画像への転送はそのまま返す', async () => {
		const request = await start(async () => ({
			status: 307,
			headers: [['location', '/nagi_ogp.jpg']],
		}));
		const response = await request('/api/og/profile-card?did=bad', {
			...withKey,
			redirect: 'manual',
		});
		expect(response.status).toBe(307);
		expect(response.headers.get('location')).toBe('/nagi_ogp.jpg');
	});

	it('混んでいるとき・時間切れ・失敗は保存させない503を返す', async () => {
		const request = await start(() => new Promise(() => {}), 0);
		const [timedOut, full] = await Promise.all([
			request('/api/og/profile-card', withKey),
			request('/api/og/profile-card', withKey),
		]);
		expect(full.status).toBe(503);
		expect(timedOut.status).toBe(503);
		expect(timedOut.headers.get('cache-control')).toBe('no-store');
		const stats = await (await request('/stats', withKey)).json();
		expect(stats.counts).toMatchObject({ queue_full: 1, timeout: 1 });
	});

	it('知らないカードは404、GET・HEAD以外は405、healthzは鍵なしで返す', async () => {
		const request = await start(async () => png());
		expect((await request('/api/og/secret-card', withKey)).status).toBe(404);
		expect((await request('/api/og/profile-card', { ...withKey, method: 'POST' })).status).toBe(
			405,
		);
		const health = await request('/healthz');
		expect(health.status).toBe(200);
		expect(await health.text()).toBe('ok');
	});
});
