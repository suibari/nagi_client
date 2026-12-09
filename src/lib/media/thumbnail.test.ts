import { describe, expect, it } from 'vitest';
import { thumbnailUrl } from './thumbnail';

const did = 'did:plc:qcwhrvzx6wmi5hz775uyi6fh';
const cid = 'bafkreia536j63i5wzjwj3uahidhbipbvzfcmbr47wfwuvhv55hhytuuhv4';

describe('thumbnailUrl', () => {
	it('AppView の blob を CDN の縮小版にする', () => {
		expect(thumbnailUrl(`/api/blob/${encodeURIComponent(did)}/${cid}`, 'feed_thumbnail')).toBe(
			`https://cdn.bsky.app/img/feed_thumbnail/plain/${did}/${cid}@jpeg`,
		);
		expect(thumbnailUrl(`/api/blob/${did}/${cid}`, 'avatar_thumbnail')).toBe(
			`https://cdn.bsky.app/img/avatar_thumbnail/plain/${did}/${cid}@jpeg`,
		);
		expect(thumbnailUrl(`https://nagi.suibari.com/api/blob/${did}/${cid}`, 'avatar')).toBe(
			`https://cdn.bsky.app/img/avatar/plain/${did}/${cid}@jpeg`,
		);
	});

	it('Bluesky CDN のアバターは avatar_thumbnail のときだけ置き換える', () => {
		const avatar = `https://cdn.bsky.app/img/avatar/plain/${did}/${cid}@jpeg`;
		expect(thumbnailUrl(avatar, 'avatar_thumbnail')).toBe(
			`https://cdn.bsky.app/img/avatar_thumbnail/plain/${did}/${cid}@jpeg`,
		);
		expect(thumbnailUrl(avatar, 'avatar')).toBeUndefined();
		expect(
			thumbnailUrl(
				`https://cdn.bsky.app/img/feed_fullsize/plain/${did}/${cid}@jpeg`,
				'avatar_thumbnail',
			),
		).toBeUndefined();
	});

	it('対象外の URL は変えない', () => {
		expect(thumbnailUrl('https://example.com/a.png', 'feed_thumbnail')).toBeUndefined();
		expect(
			thumbnailUrl(`https://evil.example/api/blob/${did}/${cid}`, 'feed_thumbnail'),
		).toBeUndefined();
		expect(thumbnailUrl(`/api/blob/not-a-did/${cid}`, 'feed_thumbnail')).toBeUndefined();
		expect(thumbnailUrl('data:image/png;base64,AAAA', 'avatar_thumbnail')).toBeUndefined();
		expect(thumbnailUrl('blob:http://localhost/abc', 'avatar_thumbnail')).toBeUndefined();
	});
});
