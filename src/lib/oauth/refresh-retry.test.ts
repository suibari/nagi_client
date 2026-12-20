import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRefreshRetry } from './refresh-retry';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createRefreshRetry', () => {
	it('backs off between transient failures and caps at the last delay', async () => {
		const attempts: number[] = [];
		const attempt = vi.fn(async () => {
			attempts.push(Date.now());
			retry.schedule();
		});
		const retry = createRefreshRetry(attempt, [10, 20, 40]);
		const start = Date.now();
		retry.schedule();
		await vi.advanceTimersByTimeAsync(10 + 20 + 40 + 40);
		expect(attempts.map((at) => at - start)).toEqual([10, 30, 70, 110]);
	});

	it('does not stack timers when several requests fail at once', async () => {
		const attempt = vi.fn(async () => {});
		const retry = createRefreshRetry(attempt, [10]);
		retry.schedule();
		retry.schedule();
		retry.schedule();
		await vi.advanceTimersByTimeAsync(100);
		expect(attempt).toHaveBeenCalledTimes(1);
	});

	it('starts over after a success and stops after reset', async () => {
		const attempt = vi.fn(async () => {});
		const retry = createRefreshRetry(attempt, [10, 1000]);
		retry.schedule();
		await vi.advanceTimersByTimeAsync(10);
		retry.reset();
		retry.schedule();
		await vi.advanceTimersByTimeAsync(10);
		expect(attempt).toHaveBeenCalledTimes(2);
		retry.schedule();
		retry.reset();
		await vi.advanceTimersByTimeAsync(5000);
		expect(attempt).toHaveBeenCalledTimes(2);
		expect(retry.pending).toBe(false);
	});

	it('retries immediately when going back online, only if a retry is pending', async () => {
		const attempt = vi.fn(async () => {});
		const retry = createRefreshRetry(attempt, [60_000]);
		retry.retryNow();
		expect(attempt).not.toHaveBeenCalled();
		retry.schedule();
		retry.retryNow();
		expect(attempt).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(attempt).toHaveBeenCalledTimes(1);
	});
});
