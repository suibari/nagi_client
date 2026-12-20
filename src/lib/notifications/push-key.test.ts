import { describe, expect, it } from 'vitest';
import { subscriptionKeyMatches, urlBase64ToUint8Array } from './push-key';

const CURRENT = 'BAECAwQ';
const OLD = 'BAkICgs';
const options = (key: string | null) => ({
	options: {
		applicationServerKey: key ? (urlBase64ToUint8Array(key).buffer as ArrayBuffer) : null,
		userVisibleOnly: true,
	},
});

describe('subscriptionKeyMatches', () => {
	it('matches a subscription made with the current VAPID key', () => {
		expect(subscriptionKeyMatches(options(CURRENT), CURRENT)).toBe(true);
	});

	it('detects a subscription made with another VAPID key', () => {
		expect(subscriptionKeyMatches(options(OLD), CURRENT)).toBe(false);
		expect(subscriptionKeyMatches(options('BAECAwQF'), CURRENT)).toBe(false);
	});

	it('cannot tell when the browser does not expose the key', () => {
		expect(subscriptionKeyMatches(options(null), CURRENT)).toBeNull();
		expect(
			subscriptionKeyMatches({} as unknown as Pick<PushSubscription, 'options'>, CURRENT),
		).toBeNull();
		expect(subscriptionKeyMatches(options(OLD), '')).toBeNull();
	});
});
