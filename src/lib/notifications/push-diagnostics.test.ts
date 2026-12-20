import { afterEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ track: vi.fn(), umami: vi.fn() }));
vi.mock('@vercel/analytics', () => ({ track: sent.track }));
vi.mock('$lib/analytics/umami', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/analytics/umami')>()),
	trackUmami: sent.umami,
}));

import { reportPushDiagnostic } from './push-diagnostics';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	sent.track.mockReset();
	sent.umami.mockReset();
});

describe('reportPushDiagnostic (SEO-15)', () => {
	it('sends the same fixed items to Vercel and Umami under /push', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		vi.stubGlobal('Notification', { permission: 'denied' });
		reportPushDiagnostic({ event: 'subscription-lost', installations: 9 });
		const properties = { installations: 5, permission: 'denied', display: 'unknown' };
		expect(sent.track).toHaveBeenCalledWith('push_subscription_lost', properties);
		expect(sent.umami).toHaveBeenCalledWith('push_subscription_lost', '/push', properties);
	});

	it('names each transition and keeps only its fixed detail', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		reportPushDiagnostic({ event: 'subscribed', created: true });
		reportPushDiagnostic({ event: 'unsubscribed', trigger: 'account_removed' });
		reportPushDiagnostic({ event: 'server-invalidated' });
		reportPushDiagnostic({ event: 'subscription-repaired' });
		expect(sent.track.mock.calls).toEqual([
			['push_subscribed', { created: true, permission: 'unsupported', display: 'unknown' }],
			[
				'push_unsubscribed',
				{ trigger: 'account_removed', permission: 'unsupported', display: 'unknown' },
			],
			['push_server_invalidated', { permission: 'unsupported', display: 'unknown' }],
			['push_subscription_repaired', { permission: 'unsupported', display: 'unknown' }],
		]);
	});

	it('never lets analytics break the Push operation', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		sent.track.mockImplementation(() => {
			throw new Error('blocked');
		});
		sent.umami.mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(() => reportPushDiagnostic({ event: 'server-invalidated' })).not.toThrow();
	});
});
