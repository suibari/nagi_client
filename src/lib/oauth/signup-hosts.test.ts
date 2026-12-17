import { describe, expect, it, vi } from 'vitest';
import { isNagiSignupOpen, NAGI_SIGNUP_URL } from './signup-hosts';

const answering = (body: unknown, status = 200) =>
	vi.fn<typeof fetch>(async () => Response.json(body, { status }));

describe('Nagi signup availability', () => {
	it('is open only when the server says no invite code is needed', async () => {
		const fetcher = answering({ inviteCodeRequired: false });
		await expect(isNagiSignupOpen(fetcher)).resolves.toBe(true);
		expect(fetcher).toHaveBeenCalledExactlyOnceWith(
			`${NAGI_SIGNUP_URL}/xrpc/com.atproto.server.describeServer`,
			expect.objectContaining({ signal: expect.any(AbortSignal) }),
		);
	});

	it.each([
		['invite only', answering({ inviteCodeRequired: true })],
		['unstated', answering({})],
		['not an object', answering(null)],
		['an error response', answering({ inviteCodeRequired: false }, 503)],
		['unreachable', vi.fn<typeof fetch>().mockRejectedValue(new TypeError('network'))],
	])('is closed when the server is %s', async (_, fetcher) => {
		await expect(isNagiSignupOpen(fetcher)).resolves.toBe(false);
	});
});
