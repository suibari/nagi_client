import { describe, expect, it, vi } from 'vitest';
import { refreshInFlight, trackRefresh, waitForRefreshIdle } from './refresh-inflight';

describe('waitForRefreshIdle', () => {
	it('resolves immediately when nothing is in flight', async () => {
		expect(refreshInFlight()).toBe(false);
		await expect(waitForRefreshIdle(10)).resolves.toBe(true);
	});

	it('waits for a tracked refresh to settle, success or failure', async () => {
		let resolve!: () => void;
		let reject!: (error: Error) => void;
		trackRefresh(new Promise<void>((res) => (resolve = res)));
		trackRefresh(new Promise<void>((_res, rej) => (reject = rej)).catch(() => {}));
		expect(refreshInFlight()).toBe(true);
		const waiting = waitForRefreshIdle(1_000);
		resolve();
		reject(new Error('transient'));
		await expect(waiting).resolves.toBe(true);
		expect(refreshInFlight()).toBe(false);
	});

	it('gives up at the timeout instead of blocking navigation forever', async () => {
		vi.useFakeTimers();
		try {
			let resolve!: () => void;
			trackRefresh(new Promise<void>((res) => (resolve = res)));
			const waiting = waitForRefreshIdle(5_000);
			await vi.advanceTimersByTimeAsync(5_000);
			await expect(waiting).resolves.toBe(false);
			resolve();
			await vi.advanceTimersByTimeAsync(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it('also waits for a refresh that starts while waiting, within the same cap', async () => {
		let resolveFirst!: () => void;
		let resolveSecond!: () => void;
		trackRefresh(new Promise<void>((res) => (resolveFirst = res)));
		const waiting = waitForRefreshIdle(1_000);
		trackRefresh(new Promise<void>((res) => (resolveSecond = res)));
		resolveFirst();
		let done = false;
		void waiting.then(() => (done = true));
		await Promise.resolve();
		expect(done).toBe(false);
		resolveSecond();
		await expect(waiting).resolves.toBe(true);
	});
});
