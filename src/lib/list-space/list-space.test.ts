import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PostDraft } from '$lib/atproto/records';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { createListPost, createListReaction, memberDiff } from './pds';
import { listRecordUri, listSpaceUri, parseListRecordUri } from './records';

const OWNER = 'did:plc:owner';
const MEMBER = 'did:plc:member';
const ROOT = listRecordUri(OWNER, OWNER, 'com.suibari.nagi.post', '3root');

function account(did: string, homeList: string[] = [], spaceMembers: string[] = []) {
	const fetchHandler = vi.fn<(path: string, options?: RequestInit) => Promise<Response>>(
		async (path) => {
			if (path.includes('createSpace'))
				return Response.json({ error: 'SpaceAlreadyExists' }, { status: 400 });
			if (path.includes('listMembers'))
				return Response.json({ members: spaceMembers.map((member) => ({ did: member })) });
			if (path.includes('getPrivateList'))
				return Response.json({ members: homeList.map((member) => ({ did: member })) });
			if (path.includes('getDelegationToken')) return Response.json({ token: 'test-placeholder' });
			if (path.includes('putRecord')) return Response.json({ cid: 'bafy-created' });
			return Response.json({ outcome: 'synced' });
		},
	);
	const oauth = { did, fetchHandler } as unknown as OAuthSession;
	vi.stubGlobal('fetch', (path: string, options?: RequestInit) => fetchHandler(path, options));
	session.set(oauth);
	return { oauth, fetchHandler };
}

const calls = (fetchHandler: ReturnType<typeof account>['fetchHandler']) =>
	fetchHandler.mock.calls.map(([path, options]) => ({
		path,
		body: options?.body ? JSON.parse(String(options.body)) : undefined,
	}));

const draft = (extra: Partial<PostDraft> = {}): PostDraft => ({
	text: 'hello',
	facets: [],
	langs: ['ja'],
	createdAt: '2026-12-12T00:00:00.000Z',
	attachments: [],
	linkCards: [],
	...extra,
});

afterEach(() => {
	session.set(null);
	vi.unstubAllGlobals();
});

describe('list record URI', () => {
	it('round-trips the owner, writer and rkey', () => {
		const uri = listRecordUri(OWNER, MEMBER, 'com.suibari.nagi.post', '3abc');
		expect(uri.startsWith(`${listSpaceUri(OWNER)}/`)).toBe(true);
		expect(parseListRecordUri(uri)).toEqual({
			ownerDid: OWNER,
			writerDid: MEMBER,
			collection: 'com.suibari.nagi.post',
			rkey: '3abc',
		});
		expect(parseListRecordUri('at://did:plc:owner/com.suibari.nagi.post/3abc')).toBeUndefined();
	});
});

describe('memberDiff (PROFILE-13)', () => {
	it('adds missing Home list members and removes the ones taken out', () => {
		expect(memberDiff(['did:plc:a', 'did:plc:b'], ['did:plc:b', 'did:plc:c'], OWNER)).toEqual({
			add: ['did:plc:c'],
			remove: ['did:plc:a'],
		});
	});
	it('never lists the owner as a member', () => {
		expect(memberDiff([OWNER], [OWNER], OWNER)).toEqual({ add: [], remove: [] });
	});
});

describe('createListPost (POST-14)', () => {
	it('writes into the own list space, never to the public repo, and asks the AppView to sync', async () => {
		const { fetchHandler } = account(OWNER, [MEMBER], []);
		const created = await createListPost(draft());
		const sent = calls(fetchHandler);
		expect(sent.some(({ path }) => path.includes('com.atproto.repo.'))).toBe(false);
		const put = sent.find(({ path }) => path.includes('com.atproto.space.putRecord'))!;
		expect(put.body).toMatchObject({
			space: listSpaceUri(OWNER),
			repo: OWNER,
			collection: 'com.suibari.nagi.post',
			record: { $type: 'com.suibari.nagi.post', text: 'hello' },
		});
		expect(put.body.record.kossori).toBeUndefined();
		// ホームリストの人をメンバーに足してから書く。
		const members = sent.find(({ path }) => path.includes('putMembers'))!;
		expect(members.body.members).toEqual([{ did: MEMBER, read: true, write: true }]);
		expect(sent.findIndex(({ path }) => path.includes('putMembers'))).toBeLessThan(
			sent.findIndex(({ path }) => path.includes('putRecord')),
		);
		expect(sent.some(({ path }) => path.includes('syncListSpace'))).toBe(true);
		expect(parseListRecordUri(created.uri)?.ownerDid).toBe(OWNER);
	});

	it('writes a member reply into the owner space as the member repo', async () => {
		const { fetchHandler } = account(MEMBER);
		await createListPost(
			draft({ reply: { root: { uri: ROOT, cid: 'c' }, parent: { uri: ROOT, cid: 'c' } } }),
		);
		const sent = calls(fetchHandler);
		expect(sent.some(({ path }) => path.includes('com.atproto.repo.'))).toBe(false);
		expect(sent.some(({ path }) => path.includes('memberspace'))).toBe(false);
		const put = sent.find(({ path }) => path.includes('putRecord'))!;
		expect(put.body).toMatchObject({ space: listSpaceUri(OWNER), repo: MEMBER });
	});
});

describe('createListReaction (FEED-22)', () => {
	it('puts the reaction into the owner space', async () => {
		const { oauth, fetchHandler } = account(MEMBER);
		const { uri } = await createListReaction(oauth, { uri: ROOT, cid: 'c' }, '🌸');
		const put = calls(fetchHandler).find(({ path }) => path.includes('putRecord'))!;
		expect(put.body).toMatchObject({
			space: listSpaceUri(OWNER),
			repo: MEMBER,
			collection: 'com.suibari.nagi.reaction',
			record: { subject: { uri: ROOT }, emoji: '🌸' },
		});
		expect(parseListRecordUri(uri)?.writerDid).toBe(MEMBER);
	});
});
