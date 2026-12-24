import { afterEach, describe, expect, it, vi } from 'vitest';
import { RenderPool, type RenderJob, type RenderResult, type Runner } from './pool.js';

const job: RenderJob = { card: 'profile-card', method: 'GET', query: { did: 'did:plc:alice' } };
const png: RenderResult = {
	status: 200,
	headers: [['content-type', 'image/png']],
	body: new Uint8Array([1]),
};

/** run() のたびに外から解決できる約束を返す枠。 */
function manualRunners() {
	const calls: { resolve(value: RenderResult): void; reject(error: Error): void }[] = [];
	const createRunner = (): Runner => ({
		run: () => new Promise((resolve, reject) => calls.push({ resolve, reject })),
		close: async () => {},
	});
	return { calls, createRunner };
}

afterEach(() => {
	vi.useRealTimers();
});

describe('RenderPool', () => {
	it('同時に描くのは concurrency 枚までで、終わった枠で次を描く', async () => {
		const { calls, createRunner } = manualRunners();
		const pool = new RenderPool({ concurrency: 2, queueMax: 4, deadlineMs: 5_000, createRunner });
		const settled = [pool.submit(job), pool.submit(job), pool.submit(job)];
		expect(calls).toHaveLength(2);
		expect(pool.stats()).toMatchObject({ busy: 2, queued: 1 });
		calls[0].resolve(png);
		await expect(settled[0]).resolves.toMatchObject({ outcome: 'rendered', result: png });
		expect(calls).toHaveLength(3);
		calls[1].resolve(png);
		calls[2].resolve(png);
		await Promise.all(settled);
		expect(pool.stats().counts.rendered).toBe(3);
	});

	it('待ちが上限に達したら描かずにすぐ返す', async () => {
		const { calls, createRunner } = manualRunners();
		const pool = new RenderPool({ concurrency: 1, queueMax: 1, deadlineMs: 5_000, createRunner });
		void pool.submit(job);
		void pool.submit(job);
		await expect(pool.submit(job)).resolves.toMatchObject({ outcome: 'queue_full' });
		expect(calls).toHaveLength(1);
		expect(pool.stats().counts.queue_full).toBe(1);
	});

	it('締め切りを過ぎた待ちは描かずに外し、描画中のものも諦めて返す', async () => {
		vi.useFakeTimers();
		const { calls, createRunner } = manualRunners();
		const pool = new RenderPool({ concurrency: 1, queueMax: 4, deadlineMs: 5_000, createRunner });
		const rendering = pool.submit(job);
		const waiting = pool.submit(job);
		await vi.advanceTimersByTimeAsync(5_000);
		await expect(rendering).resolves.toMatchObject({ outcome: 'timeout' });
		await expect(waiting).resolves.toMatchObject({ outcome: 'timeout' });
		expect(pool.stats()).toMatchObject({ busy: 1, queued: 0 });

		// 諦めた描画が終わるまで枠は空かない。終わったら次の要求を描ける。
		calls[0].resolve(png);
		await vi.advanceTimersByTimeAsync(0);
		const next = pool.submit(job);
		expect(calls).toHaveLength(2);
		calls[1].resolve(png);
		await expect(next).resolves.toMatchObject({ outcome: 'rendered' });
		expect(pool.stats().counts).toMatchObject({ timeout: 2, rendered: 1 });
	});

	it('枠が失敗したら worker_error を返し、枠は次の要求に使う', async () => {
		const { calls, createRunner } = manualRunners();
		const pool = new RenderPool({ concurrency: 1, queueMax: 4, deadlineMs: 5_000, createRunner });
		const failed = pool.submit(job);
		calls[0].reject(new Error('boom'));
		await expect(failed).resolves.toMatchObject({ outcome: 'worker_error' });
		const next = pool.submit(job);
		await vi.waitFor(() => expect(calls).toHaveLength(2));
		calls[1].resolve(png);
		await expect(next).resolves.toMatchObject({ outcome: 'rendered' });
	});
});
