import { afterEach, describe, expect, it, vi } from 'vitest';

const sent = vi.hoisted(() => ({ umami: vi.fn() }));
vi.mock('$lib/analytics/umami', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/analytics/umami')>()),
	trackUmami: sent.umami,
}));

import { reportPushDiagnostic } from './push-diagnostics';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	sent.umami.mockReset();
});

describe('reportPushDiagnostic (SEO-15)', () => {
	it('sends the fixed items to Umami under /push', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		vi.stubGlobal('Notification', { permission: 'denied' });
		reportPushDiagnostic({ event: 'subscription-lost', installations: 9 });
		const properties = { installations: 5, permission: 'denied', display: 'unknown' };
		expect(sent.umami).toHaveBeenCalledWith('push_subscription_lost', '/push', properties);
	});

	it('names each transition and keeps only its fixed detail', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		reportPushDiagnostic({ event: 'subscribed', created: true });
		reportPushDiagnostic({ event: 'unsubscribed', trigger: 'account_removed' });
		reportPushDiagnostic({ event: 'server-invalidated' });
		reportPushDiagnostic({ event: 'subscription-repaired' });
		expect(sent.umami.mock.calls).toEqual([
			[
				'push_subscribed',
				'/push',
				{ created: true, permission: 'unsupported', display: 'unknown' },
			],
			[
				'push_unsubscribed',
				'/push',
				{ trigger: 'account_removed', permission: 'unsupported', display: 'unknown' },
			],
			['push_server_invalidated', '/push', { permission: 'unsupported', display: 'unknown' }],
			['push_subscription_repaired', '/push', { permission: 'unsupported', display: 'unknown' }],
		]);
	});

	it('never lets analytics break the Push operation', () => {
		vi.spyOn(console, 'info').mockImplementation(() => undefined);
		sent.umami.mockImplementation(() => {
			throw new Error('blocked');
		});
		expect(() => reportPushDiagnostic({ event: 'server-invalidated' })).not.toThrow();
	});
});
