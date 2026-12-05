import { describe, expect, it } from 'vitest';
import { arrivalsToAnnounce, rememberAnnounced, unreadIncreased } from './arrivals';

describe('arrivalsToAnnounce', () => {
	it('skips own posts and posts another tab already announced', () => {
		const arrivals = [
			{ uri: 'at://me/1', authorDid: 'did:me' },
			{ uri: 'at://a/1', authorDid: 'did:a' },
			{ uri: 'at://b/1', authorDid: 'did:b' },
			{ uri: 'at://b/1', authorDid: 'did:b' },
		];
		expect(arrivalsToAnnounce(arrivals, 'did:me', ['at://a/1'])).toEqual(['at://b/1']);
	});

	it('remembers a bounded list', () => {
		const many = Array.from({ length: 250 }, (_, i) => `at://x/${i}`);
		const remembered = rememberAnnounced([], many);
		expect(remembered).toHaveLength(200);
		expect(remembered.at(-1)).toBe('at://x/249');
	});
});

describe('unreadIncreased', () => {
	it('stays quiet on the first fetch after a session starts', () => {
		expect(unreadIncreased(3, undefined, undefined)).toBe(false);
	});

	it('plays when the count grows past this tab and the shared count', () => {
		expect(unreadIncreased(2, 1, 1)).toBe(true);
		expect(unreadIncreased(2, 1, undefined)).toBe(true);
		// 別のタブがすでに同じ件数で鳴らしている。
		expect(unreadIncreased(2, 1, 2)).toBe(false);
		expect(unreadIncreased(1, 2, 0)).toBe(false);
	});
});
