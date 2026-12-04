import { afterEach, describe, expect, it, vi } from 'vitest';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { setMute } from '$lib/api/appview';
import { muteRkey } from './records';
import { privateStorage } from './state.svelte';

const POST = 'at://did:plc:alice/com.suibari.nagi.post/3abc';

function account() {
	const bodies: { path: string; body: unknown }[] = [];
	const fetchHandler = vi.fn<(path: string, options?: RequestInit) => Promise<Response>>(
		async (path, options) => {
			bodies.push({ path, body: options?.body ? JSON.parse(String(options.body)) : undefined });
			if (path.includes('getDelegationToken')) return Response.json({ token: 'test-placeholder' });
			if (path.includes('syncPrivateSpace'))
				return Response.json({ storage: 'space', enabled: true });
			return Response.json({ muted: true });
		},
	);
	const oauth = { did: 'did:plc:owner', fetchHandler } as unknown as OAuthSession;
	vi.stubGlobal('fetch', (path: string, options?: RequestInit) => fetchHandler(path, options));
	return { oauth, bodies };
}

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
	getItem: (key: string) => storage.get(key) ?? null,
	setItem: (key: string, value: string) => void storage.set(key, value),
	removeItem: (key: string) => void storage.delete(key),
	clear: () => storage.clear(),
});

afterEach(() => {
	session.set(null);
	privateStorage.clear();
	localStorage.clear();
});

describe('投稿・リアクション・絵文字のミュート（MOD-06）', () => {
	it('保存先が自分の PDS なら、ミュートのレコードとして space へ書く', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		const subject = `did:plc:reactor ${POST}`;
		await setMute('reaction', subject, true);
		const put = owner.bodies.find((call) => call.path === '/xrpc/com.atproto.space.putRecord');
		expect(put?.body).toMatchObject({
			collection: 'com.suibari.nagi.private.mute',
			rkey: await muteRkey('reaction', subject),
			record: { subjectType: 'reaction', subject },
		});
		expect(owner.bodies.some((call) => call.path.includes('com.suibari.nagi.setMute'))).toBe(false);
	});

	it('保存先が Nagi なら AppView の setMute を呼ぶ', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'appview', enabled: true });
		await setMute('post', POST, true);
		const call = owner.bodies.find((c) => c.path.includes('com.suibari.nagi.setMute'));
		expect(call?.body).toEqual({ subjectType: 'post', subject: POST, muted: true });
	});

	it('自分のリアクションは space へ書く前に拒む', async () => {
		const owner = account();
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		await expect(setMute('reaction', `did:plc:owner ${POST}`, true)).rejects.toThrow();
	});
});
