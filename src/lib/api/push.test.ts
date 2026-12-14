import { afterEach, describe, expect, it, vi } from 'vitest';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { refreshPushSubscription, registerPushSubscription } from './appview';

afterEach(() => {
	vi.unstubAllGlobals();
	session.set(null);
});

describe('refreshPushSubscription', () => {
	it('sends both the installation capability and rotated browser subscription', async () => {
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ registered: true }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			}),
		);
		vi.stubGlobal('fetch', fetchMock);
		const input = {
			installationId: '7db73bd8-dd80-4df8-96c5-e49e54e08b55',
			capability: 'JYV5uMq3SNE5GttjOVhhoYftmBIlRKKkNyRCI9mkoX4',
			endpoint: 'https://push.example/new-endpoint',
			keys: { p256dh: 'new-p256dh', auth: 'new-auth' },
		};

		await refreshPushSubscription(input);

		const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
		expect(JSON.parse(String(request.body))).toEqual(input);
	});
});

describe('registerPushSubscription', () => {
	it('通知の文面の言語を一緒に送る（NOTIFY-12）', async () => {
		const fetchHandler = vi.fn(async (_url: string, _init?: RequestInit) =>
			Response.json({ registered: true }),
		);
		session.set({ did: 'did:plc:push', fetchHandler } as unknown as OAuthSession);
		const input = {
			endpoint: 'https://push.example/endpoint',
			keys: { p256dh: 'p256dh', auth: 'auth' },
			installationId: '7db73bd8-dd80-4df8-96c5-e49e54e08b55',
			capability: 'JYV5uMq3SNE5GttjOVhhoYftmBIlRKKkNyRCI9mkoX4',
		};

		await registerPushSubscription({ ...input, locale: 'en' });
		await registerPushSubscription(input);

		const body = (call: number) => JSON.parse(String(fetchHandler.mock.calls[call]?.[1]?.body));
		expect(body(0)).toEqual({ ...input, locale: 'en' });
		expect(body(1)).toEqual(input);
	});
});
