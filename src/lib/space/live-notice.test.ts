import { afterEach, describe, expect, it, vi } from 'vitest';
import { get, writable } from 'svelte/store';

const auth = vi.hoisted(() => ({ session: undefined as unknown }));
vi.mock('$lib/oauth/session.svelte', async () => {
	const { writable } = await import('svelte/store');
	auth.session = writable<{ did: string } | null>(null);
	return { session: auth.session };
});
vi.mock('$lib/sso/links', () => ({ SSO_APPS: { space: 'https://nagi-space.suibari.com' } }));

const { SPACE_LIVE_URL, fetchSpaceLive, spaceLive, startSpaceLiveNotice } =
	await import('./live-notice');
const session = auth.session as ReturnType<typeof writable<{ did: string } | null>>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let stop: (() => void) | undefined;
afterEach(() => {
	stop?.();
	stop = undefined;
	session.set(null);
});

describe('fetchSpaceLive', () => {
	it('Nagi Space の公開APIを資格情報なしで呼ぶ', async () => {
		const fetcher = vi.fn(async () => json({ live: true }));
		expect(await fetchSpaceLive(fetcher)).toBe(true);
		expect(fetcher).toHaveBeenCalledWith('https://nagi-space.suibari.com/api/live', {
			credentials: 'omit',
		});
		expect(SPACE_LIVE_URL).toBe('https://nagi-space.suibari.com/api/live');
	});

	it.each([
		['live が false', json({ live: false })],
		['live が真偽値でない', json({ live: 'yes' })],
		['HTTP エラー', json({ live: true }, 500)],
		['JSON でない', new Response('<html>')],
	])('%s なら開催中とみなさない', async (_, response) => {
		expect(await fetchSpaceLive(async () => response)).toBe(false);
	});

	it('通信に失敗したら開催中とみなさない', async () => {
		expect(
			await fetchSpaceLive(async () => {
				throw new TypeError('network');
			}),
		).toBe(false);
	});
});

describe('startSpaceLiveNotice', () => {
	it('未ログインでは問い合わせない', async () => {
		const fetcher = vi.fn(async () => json({ live: true }));
		stop = startSpaceLiveNotice(fetcher);
		await Promise.resolve();
		expect(fetcher).not.toHaveBeenCalled();
		expect(get(spaceLive)).toBe(0);
	});

	it('ログインすると問い合わせ、開催中なら 1、ログアウトで 0 に戻す', async () => {
		const fetcher = vi.fn(async () => json({ live: true }));
		stop = startSpaceLiveNotice(fetcher);
		session.set({ did: 'did:plc:alice' });
		await vi.waitFor(() => expect(get(spaceLive)).toBe(1));
		session.set(null);
		expect(get(spaceLive)).toBe(0);
	});

	it('ログアウト後に届いた応答は反映しない', async () => {
		let resolve!: (response: Response) => void;
		const fetcher = vi.fn(() => new Promise<Response>((yes) => (resolve = yes)));
		stop = startSpaceLiveNotice(fetcher);
		session.set({ did: 'did:plc:alice' });
		session.set(null);
		resolve(json({ live: true }));
		await new Promise((done) => setTimeout(done, 0));
		expect(get(spaceLive)).toBe(0);
	});
});
