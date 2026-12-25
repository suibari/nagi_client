import { describe, expect, it } from 'vitest';
import { buzzwordPostHref, quoteBuzzword } from './buzzwords';

describe('buzzwordPostHref', () => {
	it('Nagi の投稿の AT-URI は投稿ページへのリンクにする', () => {
		expect(buzzwordPostHref('at://did:plc:abc123/com.suibari.nagi.post/3lnukadoko22')).toBe(
			'/thread/did:plc:abc123/3lnukadoko22',
		);
		expect(buzzwordPostHref('at://did:web:example.com/com.suibari.nagi.post/abc')).toBe(
			'/thread/did:web:example.com/abc',
		);
	});

	it('postUri の無い旧結果はリンクにしない', () => {
		expect(buzzwordPostHref(undefined)).toBeUndefined();
		expect(buzzwordPostHref('')).toBeUndefined();
	});

	it('不正な形はリンクにしない', () => {
		for (const uri of [
			'https://example.com/post/1',
			'at://did:plc:abc',
			'at://did:plc:abc/com.suibari.nagi.post',
			'at://did:plc:abc/com.suibari.nagi.post/',
			'at://handle.test/com.suibari.nagi.post/abc',
			'at://did:plc:abc/com.suibari.nagi.post/abc/extra',
			'at://did:plc:abc/app.bsky.feed.post/abc',
			'at://did:plc:abc/com.suibari.nagi.post/a b',
			'javascript:alert(1)',
			42,
		])
			expect(buzzwordPostHref(uri)).toBeUndefined();
	});
});

describe('quoteBuzzword', () => {
	it('日本語は「」、それ以外は “” で囲む', () => {
		expect(quoteBuzzword('ぬか床')).toBe('「ぬか床」');
		expect(quoteBuzzword('so cozy')).toBe('“so cozy”');
	});
});
