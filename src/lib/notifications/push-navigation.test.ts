import { describe, expect, it, vi } from 'vitest';
import {
	handlePushNavigateMessage,
	pickPushClient,
	pushNavigateTarget,
	requestPushSpaNavigation,
	waitForOAuthRefreshLocks,
} from './push-navigation';

describe('pickPushClient', () => {
	it('prefers the focused, then visible, then first client', () => {
		const hidden = { visibilityState: 'hidden', postMessage: vi.fn() };
		const visible = { visibilityState: 'visible', postMessage: vi.fn() };
		const focused = { focused: true, visibilityState: 'hidden', postMessage: vi.fn() };
		expect(pickPushClient([hidden, visible, focused])).toBe(focused);
		expect(pickPushClient([hidden, visible])).toBe(visible);
		expect(pickPushClient([hidden])).toBe(hidden);
		expect(pickPushClient([])).toBeUndefined();
	});
});

describe('requestPushSpaNavigation', () => {
	it('resolves true when the page acknowledges', async () => {
		const client = {
			postMessage: vi.fn((_message: unknown, transfer?: Transferable[]) => {
				(transfer?.[0] as MessagePort).postMessage({ type: 'nagi:navigate-ack' });
			}),
		};
		await expect(requestPushSpaNavigation(client, '/notifications', 100)).resolves.toBe(true);
		expect(client.postMessage).toHaveBeenCalledWith(
			{ type: 'nagi:navigate', url: '/notifications' },
			expect.anything(),
		);
	});

	it('resolves false when the page does not answer (old or hung page)', async () => {
		const client = { postMessage: vi.fn() };
		await expect(requestPushSpaNavigation(client, '/notifications', 10)).resolves.toBe(false);
	});

	it('resolves false when posting throws', async () => {
		const client = {
			postMessage: vi.fn(() => {
				throw new Error('gone');
			}),
		};
		await expect(requestPushSpaNavigation(client, '/notifications', 10)).resolves.toBe(false);
	});
});

describe('waitForOAuthRefreshLocks', () => {
	it('returns at once when no oauth lock is held', async () => {
		const locks = { query: vi.fn(async () => ({ held: [{ name: 'other' }] })) };
		await expect(waitForOAuthRefreshLocks(locks, 100)).resolves.toBe(true);
	});

	it('waits until the oauth lock is released', async () => {
		let calls = 0;
		const locks = {
			query: vi.fn(async () => ({
				held: ++calls < 3 ? [{ name: '@atproto-oauth-client-did:plc:alice' }] : [],
			})),
		};
		await expect(waitForOAuthRefreshLocks(locks, 1_000, 1)).resolves.toBe(true);
		expect(calls).toBe(3);
	});

	it('gives up at the timeout and when locks are unavailable', async () => {
		const locks = {
			query: vi.fn(async () => ({ held: [{ name: '@atproto-oauth-client-did:plc:alice' }] })),
		};
		await expect(waitForOAuthRefreshLocks(locks, 10, 1)).resolves.toBe(false);
		await expect(waitForOAuthRefreshLocks(undefined, 10)).resolves.toBe(false);
	});
});

describe('pushNavigateTarget / handlePushNavigateMessage', () => {
	const origin = 'https://nagi.example';

	it('accepts same-origin paths and rejects cross-origin or foreign messages', () => {
		expect(pushNavigateTarget({ type: 'nagi:navigate', url: '/thread/1?x=2#y' }, origin)).toBe(
			'/thread/1?x=2#y',
		);
		expect(
			pushNavigateTarget(
				{ type: 'nagi:navigate', url: 'https://nagi.example/notifications' },
				origin,
			),
		).toBe('/notifications');
		expect(
			pushNavigateTarget({ type: 'nagi:navigate', url: 'https://evil.example/' }, origin),
		).toBeNull();
		expect(pushNavigateTarget({ type: 'nagi:push' }, origin)).toBeNull();
		expect(pushNavigateTarget(null, origin)).toBeNull();
	});

	it('acknowledges before navigating and falls back when SPA navigation fails', async () => {
		const order: string[] = [];
		const port = { postMessage: vi.fn(() => order.push('ack')) };
		const navigate = vi.fn(async () => {
			order.push('navigate');
			throw new Error('chunk failed');
		});
		const fallback = vi.fn(() => order.push('fallback'));
		expect(
			handlePushNavigateMessage(
				{ data: { type: 'nagi:navigate', url: '/notifications' }, ports: [port] },
				origin,
				navigate,
				fallback,
			),
		).toBe(true);
		await vi.waitFor(() => expect(fallback).toHaveBeenCalledWith('/notifications'));
		expect(order).toEqual(['ack', 'navigate', 'fallback']);
	});

	it('does not acknowledge a rejected target', () => {
		const port = { postMessage: vi.fn() };
		expect(
			handlePushNavigateMessage(
				{ data: { type: 'nagi:navigate', url: 'https://evil.example/' }, ports: [port] },
				origin,
				vi.fn(async () => {}),
				vi.fn(),
			),
		).toBe(false);
		expect(port.postMessage).not.toHaveBeenCalled();
	});
});
