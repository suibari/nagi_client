import { describe, expect, it } from 'vitest';
import { countsTowardBadge, pushClickTarget, pushNotificationBody } from './push-display';

describe('pushNotificationBody', () => {
	it('adds the recipient only when two or more accounts are registered on the device', () => {
		const payload = { body: 'こんにちは', recipientHandle: 'alice.test' };
		expect(pushNotificationBody(payload, 1)).toBe('こんにちは');
		expect(pushNotificationBody(payload, 2)).toBe('@alice.test · こんにちは');
		expect(pushNotificationBody({ recipientHandle: 'alice.test' }, 2)).toBe('@alice.test');
	});

	it('keeps payloads from older servers unchanged', () => {
		expect(pushNotificationBody({ body: 'こんにちは' }, 3)).toBe('こんにちは');
	});
});

describe('pushClickTarget', () => {
	it('routes through the account switch when the recipient is known', () => {
		const target = pushClickTarget({ url: '/notifications', recipientDid: 'did:plc:alice' });
		const url = new URL(target, 'https://nagi.example');
		expect(url.pathname).toBe('/switch-account');
		expect(url.searchParams.get('did')).toBe('did:plc:alice');
		expect(url.searchParams.get('next')).toBe('/notifications');
	});

	it('opens the url directly for older payloads', () => {
		expect(pushClickTarget({ url: '/advent' })).toBe('/advent');
		expect(pushClickTarget(undefined)).toBe('/notifications');
	});
});

it('お知らせとBlueskyの通知は、アプリバッジを増やさない（NOTIFY-07・NOTIFY-13）', () => {
	expect(countsTowardBadge('announcement')).toBe(false);
	expect(countsTowardBadge('homeDigest')).toBe(false);
	expect(countsTowardBadge('blueskyReply')).toBe(false);
	expect(countsTowardBadge('reply')).toBe(true);
	expect(countsTowardBadge(undefined)).toBe(true);
});
