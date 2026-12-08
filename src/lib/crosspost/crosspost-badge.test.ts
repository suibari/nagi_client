import { describe, expect, it } from 'vitest';
import type { PostView } from '$lib/api/types';
import { crosspostBadge, goneCrossposts } from './target.svelte';

const ME = 'did:plc:me';
const OTHER = 'did:plc:other';
const ref = { uri: `at://${ME}/app.bsky.feed.post/a`, cid: 'c' };

function post(author: string, fields: Partial<PostView> = {}) {
	return {
		uri: `at://${author}/com.suibari.nagi.post/${Math.random().toString(36).slice(2)}`,
		author: { did: author } as PostView['author'],
		...fields,
	};
}

describe('crosspost badge (BSKY-17)', () => {
	it('shows the badge to other viewers from the AppView flag', () => {
		expect(crosspostBadge(post(OTHER, { crossposted: true }), ME)).toBe('other');
		expect(crosspostBadge(post(OTHER, { crossposted: true }), undefined)).toBe('other');
	});

	it('shows the own badge only while the copy reference is usable', () => {
		const own = post(ME, {
			crossposted: true,
			crosspost: { root: ref, tail: ref, threadRoot: ref },
		});
		expect(crosspostBadge(own, ME)).toBe('own');
		goneCrossposts.add(own.uri);
		expect(crosspostBadge(own, ME)).toBeUndefined();
	});

	it('does not badge posts that were not cross-posted or are limited', () => {
		expect(crosspostBadge(post(OTHER), ME)).toBeUndefined();
		expect(crosspostBadge(post(OTHER, { crossposted: true, kossori: true }), ME)).toBeUndefined();
		expect(
			crosspostBadge(post(OTHER, { crossposted: true, threadKossori: true }), ME),
		).toBeUndefined();
		expect(crosspostBadge(post(ME, { crossposted: true }), ME)).toBeUndefined();
	});
});
