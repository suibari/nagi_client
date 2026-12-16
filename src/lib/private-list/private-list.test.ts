import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/oauth/session.svelte', async () => {
	const { writable } = await import('svelte/store');
	return { session: writable<{ did: string } | null>(null) };
});
vi.mock('$lib/api/appview', () => ({
	getPrivateList: vi.fn(),
	setPrivateListMember: vi.fn(),
	ApiRequestError: class extends Error {},
}));

import { getPrivateList, setPrivateListMember } from '$lib/api/appview';
import { session } from '$lib/oauth/session.svelte';
import { hasOthersInHome } from './guide.svelte';
import { privateList } from './private-list.svelte';

const me = 'did:plc:me';
const bot = 'did:plc:bot';
const actor = (did: string) => ({ did, handle: `${did.slice(8)}.example` });
const signIn = (did: string) => session.set({ did } as never);

describe('hasOthersInHome（FEED-26）', () => {
	it('自分と botたんだけなら、誰も選んでいないとみなす', () => {
		expect(hasOthersInHome([], me, bot)).toBe(false);
		expect(hasOthersInHome([actor(me), actor(bot)], me, bot)).toBe(false);
		expect(hasOthersInHome([{ ...actor(bot), isBot: true }], me)).toBe(false);
	});
	it('ほかの人が1人でもいれば、選んでいるとみなす', () => {
		expect(hasOthersInHome([actor(me), actor('did:plc:alice')], me, bot)).toBe(true);
	});
});

describe('privateList（PROFILE-01）', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		privateList.clear();
		signIn(me);
	});
	const loadAlice = async () => {
		vi.mocked(getPrivateList).mockResolvedValueOnce({
			members: [actor('did:plc:alice')],
			limit: 200,
		});
		await privateList.load();
	};

	it('読み直しに失敗しても、同じ人の一覧は残す', async () => {
		await loadAlice();
		const failure = new Error('offline');
		vi.mocked(getPrivateList).mockRejectedValueOnce(failure);
		await privateList.load();
		expect(privateList.loaded).toBe(true);
		expect(privateList.has('did:plc:alice')).toBe(true);
		expect(privateList.loadError).toBe(failure);
	});

	it('アカウントを切り替えたら、失敗しても前の人の一覧を残さない', async () => {
		await loadAlice();
		signIn('did:plc:other');
		vi.mocked(getPrivateList).mockRejectedValueOnce(new Error('offline'));
		const loading = privateList.load();
		expect(privateList.members).toEqual([]);
		await loading;
		expect(privateList.loaded).toBe(false);
	});

	it('読み直しの間に加えた人を、古い応答で消さない', async () => {
		await loadAlice();
		let respond!: (value: Awaited<ReturnType<typeof getPrivateList>>) => void;
		vi.mocked(getPrivateList).mockReturnValueOnce(new Promise((resolve) => (respond = resolve)));
		const loading = privateList.load();
		await privateList.toggle(actor('did:plc:bob'), true);
		respond({ members: [actor('did:plc:alice')], limit: 200 });
		await loading;
		expect(privateList.has('did:plc:bob')).toBe(true);
	});

	it('保存に成功したときだけ、ホームを取り直す合図を進める', async () => {
		await loadAlice();
		const version = privateList.version;
		vi.mocked(setPrivateListMember).mockRejectedValueOnce(new Error('offline'));
		await expect(privateList.toggle(actor('did:plc:bob'), true)).rejects.toThrow();
		expect(privateList.version).toBe(version);
		await privateList.toggle(actor('did:plc:bob'), true);
		expect(privateList.version).toBe(version + 1);
	});
});
