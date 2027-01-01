import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryRestore } from './restore-retry';

// AUTH-27: 見えていない間に復元のやり直し（更新の可能性がある）を始めない。
describe('retryRestore while hidden', () => {
	let visibilityState = 'hidden';
	let listeners: (() => void)[] = [];

	beforeEach(() => {
		vi.useFakeTimers();
		visibilityState = 'hidden';
		listeners = [];
		vi.stubGlobal('document', {
			get visibilityState() {
				return visibilityState;
			},
			addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
			removeEventListener: (_type: string, listener: () => void) => {
				listeners = listeners.filter((l) => l !== listener);
			},
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it('waits for visibility even after the delay has passed', async () => {
		const attempt = vi.fn(async () => 'restored');
		const result = retryRestore(
			attempt,
			() => {},
			() => true,
			[10],
		);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(attempt).not.toHaveBeenCalled();
		visibilityState = 'visible';
		for (const listener of [...listeners]) listener();
		await expect(result).resolves.toBe('restored');
		expect(attempt).toHaveBeenCalledTimes(1);
	});
});
