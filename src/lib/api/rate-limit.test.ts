import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from './appview';
import { withRateLimitRetry } from './rate-limit';

const busy = () => new ApiRequestError(429, 'rate_limited', 'busy');

describe('withRateLimitRetry', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('429 なら待って同じ処理を続け、待っていることを知らせる', async () => {
		const run = vi.fn().mockRejectedValueOnce(busy()).mockResolvedValue('ok');
		const waits: boolean[] = [];
		const result = withRateLimitRetry(run, { onWait: (waiting) => waits.push(waiting) });
		await vi.advanceTimersByTimeAsync(4_999);
		expect(run).toHaveBeenCalledTimes(1);
		expect(waits).toEqual([true]);
		await vi.advanceTimersByTimeAsync(1);
		await expect(result).resolves.toBe('ok');
		expect(waits).toEqual([true, false]);
	});

	it('1分の枠が戻るまで試し、それでも429なら失敗にする', async () => {
		const run = vi.fn().mockRejectedValue(busy());
		const result = expect(withRateLimitRetry(run)).rejects.toMatchObject({ status: 429 });
		await vi.advanceTimersByTimeAsync(65_000);
		await result;
		expect(run).toHaveBeenCalledTimes(4);
	});

	it('429 以外は待たない', async () => {
		const run = vi.fn().mockRejectedValue(new ApiRequestError(403, undefined, 'denied'));
		await expect(withRateLimitRetry(run)).rejects.toMatchObject({ status: 403 });
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('待つ間に対象が変わったら、続きを試さない', async () => {
		const run = vi.fn().mockRejectedValue(busy());
		const result = expect(withRateLimitRetry(run, { active: () => false })).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(5_000);
		await result;
		expect(run).toHaveBeenCalledTimes(1);
	});
});
