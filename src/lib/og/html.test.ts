import { describe, expect, it } from 'vitest';
import * as compiled from './html.js';
import {
	isSafeDid,
	isSafeRkey,
	withAdventCardMeta,
	withHatsunagiCardMeta,
	withPostCardMeta,
	withProfileCardMeta,
	withWrappedCardMeta,
	wrappedCardTitle,
} from './html';

describe('dynamic OGP HTML', () => {
	it('accepts AT Protocol DIDs and rejects values that can escape routing or markup', () => {
		expect(isSafeDid('did:plc:qcwhrvzx6wmi5hz775uyi6fh')).toBe(true);
		expect(isSafeDid('did:web:example.com')).toBe(true);
		expect(isSafeDid('did:plc:x"><script>')).toBe(false);
		expect(isSafeDid('not-a-did')).toBe(false);
	});

	it('replaces both Open Graph and Twitter images without leaving the fixed image behind', () => {
		const html = `<!doctype html><head>
			<meta property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
			<meta property="og:image:type" content="image/jpeg" />
			<meta property="og:image:alt" content="Nagi" />
			<meta name="twitter:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
			<meta name="twitter:image:alt" content="Nagi" />
		</head>`;
		const output = withProfileCardMeta(html, 'did:plc:qcwhrvzx6wmi5hz775uyi6fh');

		expect(output).not.toContain('nagi_ogp.jpg');
		expect(output.match(/api\/profile-card/g)).toHaveLength(2);
		expect(output.match(/profile-card\?v=2&amp;did=/g)).toHaveLength(2);
		expect(output).toContain('content="image/png"');
		expect(output.match(/Nagiのプロフィールカード/g)).toHaveLength(2);
	});

	it('accepts record keys and rejects path traversal or markup', () => {
		expect(isSafeRkey('3mwxsd6ee5k2h')).toBe(true);
		expect(isSafeRkey('..')).toBe(false);
		expect(isSafeRkey('a/b')).toBe(false);
		expect(isSafeRkey('x"><script>')).toBe(false);
	});

	it('points posts and blogs at the post card with their record key', () => {
		const html = `<!doctype html><head>
			<meta property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
			<meta name="twitter:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
		</head>`;
		const did = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
		const blog = withPostCardMeta(html, did, '3mwxsd6ee5k2h', 'blog');

		expect(blog).not.toContain('nagi_ogp.jpg');
		expect(
			blog.match(
				/api\/post-card\?v=1&amp;kind=blog&amp;did=did%3Aplc%3Auixgxpiqf4i63p6rgpu7ytmx&amp;rkey=3mwxsd6ee5k2h/g,
			),
		).toHaveLength(2);
		expect(blog.match(/Nagiのブログ/g)).toHaveLength(2);
		expect(withPostCardMeta(html, did, '3mwz6vcf7jz2q', 'post')).toContain('kind=post');
	});

	it('marks only blog pages as standard.site documents for Bluesky link cards', () => {
		const html = '<!doctype html><head></head>';
		const did = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';

		expect(withPostCardMeta(html, did, '3mwxsd6ee5k2h', 'blog')).toContain(
			`<link rel="site.standard.document" href="at://${did}/site.standard.document/3mwxsd6ee5k2h" />`,
		);
		expect(withPostCardMeta(html, did, '3mwz6vcf7jz2q', 'post')).not.toContain(
			'site.standard.document',
		);
	});

	it('points a present card link at its own image without naming the person (SEASON-21)', () => {
		const html = `<!doctype html><head>
			<meta property="og:title" content="Nagi" />
			<meta property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
			<meta name="twitter:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
		</head>`;
		const token = 'AbC-123_xyzAbC-123_xy';
		for (const build of [withAdventCardMeta, compiled.withAdventCardMeta]) {
			const output = build(html, undefined, 2026, 'ja', token);
			expect(output).toContain('botたんからのクリスマスプレゼント');
			expect(output).toContain(`advent-card?v=2&amp;year=2026&amp;present=${token}`);
			expect(output).not.toContain('day=');
			const day = build(html, 3, 2026, 'en');
			expect(day).toContain('advent-card?v=2&amp;year=2026&amp;day=3&amp;lang=en');
		}
	});

	it('lang=en のリンクには英語のメタ情報と英語の共有画像を返す（SEO-07）', () => {
		const html = `<!doctype html><head>
			<meta property="og:title" content="Nagi" />
			<meta property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
			<meta property="og:image:alt" content="Nagi" />
			<meta name="twitter:image" content="https://nagi.suibari.com/nagi_ogp.jpg" />
		</head>`;
		const did = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
		for (const mod of [{ withProfileCardMeta, withPostCardMeta, withWrappedCardMeta }, compiled]) {
			const profile = mod.withProfileCardMeta(html, did, 'en');
			expect(profile).toContain(
				'profile-card?v=2&amp;did=did%3Aplc%3Auixgxpiqf4i63p6rgpu7ytmx&amp;lang=en',
			);
			expect(profile).toContain('Profile card on Nagi');
			expect(profile).not.toContain('プロフィールカード');

			const post = mod.withPostCardMeta(html, did, '3mwz6vcf7jz2q', 'post', 'en');
			expect(post).toContain('&amp;lang=en');
			expect(post).toContain('A post on Nagi');
			expect(mod.withPostCardMeta(html, did, '3mwxsd6ee5k2h', 'blog', 'en')).toContain(
				'A blog on Nagi',
			);

			const wrapped = mod.withWrappedCardMeta(html, did, 2026, 'en');
			expect(wrapped).toContain('2026 on Nagi: a look back');
			expect(wrapped).toContain(
				'wrapped-card?v=1&amp;did=did%3Aplc%3Auixgxpiqf4i63p6rgpu7ytmx&amp;year=2026&amp;lang=en',
			);
			expect(wrapped).not.toMatch(/[\u3040-\u30ff]/);

			const ja = mod.withWrappedCardMeta(html, did, 2026);
			expect(ja).toContain('Nagiの2026年のふりかえり');
			expect(ja).not.toContain('lang=en');
		}
	});

	it('初凪のページは title と og:url を1つずつ持ち、html.js とそろえる（SEO-22）', () => {
		const html =
			'<html><head><title>Nagi</title><meta property="og:image" content="https://nagi.suibari.com/nagi_ogp.jpg" /></head></html>';
		for (const lang of ['ja', 'en'] as const) {
			const output = withHatsunagiCardMeta(html, 2027, lang);
			expect(output.match(/<title>/g)).toHaveLength(1);
			expect(output).not.toContain('<title>Nagi</title>');
			expect(output.match(/property="og:url"/g)).toHaveLength(1);
			expect(output).toContain('content="https://nagi.suibari.com/nagi_ogp.jpg"');
			expect(compiled.withHatsunagiCardMeta(html, 2027, lang)).toBe(output);
		}
	});

	it('ふりかえりのタイトルは表示名を使い、空なら名前なしにする（SEASON-07）', () => {
		const html = '<!doctype html><head><meta property="og:title" content="Nagi" /></head>';
		const did = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
		for (const mod of [{ wrappedCardTitle, withWrappedCardMeta }, compiled]) {
			expect(mod.wrappedCardTitle(2026, 'ja', 'ありす')).toBe('ありすの2026年のふりかえり');
			expect(mod.wrappedCardTitle(2026, 'en', 'ありす')).toBe("ありす's 2026 on Nagi");
			expect(mod.wrappedCardTitle(2026, 'ja', ' あり\nす ')).toBe('あり すの2026年のふりかえり');
			for (const empty of [undefined, '', '   ']) {
				expect(mod.wrappedCardTitle(2026, 'ja', empty)).toBe('Nagiの2026年のふりかえり');
				expect(mod.wrappedCardTitle(2026, 'en', empty)).toBe('2026 on Nagi: a look back');
			}
			const meta = mod.withWrappedCardMeta(html, did, 2026, 'ja', 'ありす');
			expect(meta).toContain('property="og:title" content="ありすの2026年のふりかえり"');
			expect(meta).toContain('property="og:image:alt" content="ありすの2026年のふりかえり"');
			expect(mod.withWrappedCardMeta(html, did, 2026, 'ja', '<b>"x"</b>')).toContain(
				'content="&lt;b&gt;&quot;x&quot;&lt;/b&gt;の2026年のふりかえり"',
			);
		}
	});
});
