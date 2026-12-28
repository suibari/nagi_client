import { afterEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ umami: vi.fn() }));
vi.mock('$lib/analytics/umami', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/analytics/umami')>()),
	trackUmami: sent.umami,
}));

import { reportHomeDigestDiagnostic } from './diagnostics';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	sent.umami.mockReset();
});

// SEO-21
describe('reportHomeDigestDiagnostic', () => {
	it('sends only fixed values to Umami under /home-digest', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		reportHomeDigestDiagnostic({ event: 'skipped', trigger: 'focus', reason: 'throttled' });
		reportHomeDigestDiagnostic({ event: 'fetch', trigger: 'periodic', result: 'unauthorized' });
		expect(sent.umami.mock.calls).toEqual([
			[
				'home_digest_skipped',
				'/home-digest',
				{ trigger: 'focus', reason: 'throttled', display: 'unknown' },
			],
			[
				'home_digest_fetch',
				'/home-digest',
				{ trigger: 'periodic', result: 'unauthorized', display: 'unknown' },
			],
		]);
	});

	it('never lets analytics break the fetch', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		sent.umami.mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(() =>
			reportHomeDigestDiagnostic({ event: 'fetch', trigger: 'push', result: 'failed' }),
		).not.toThrow();
	});
});
