import { describe, expect, it } from 'vitest';
import type { Facet } from '$lib/api/types';
import { reapplyTranslationFacets } from './translationFacets';

const encoder = new TextEncoder();
const bytes = (value: string) => encoder.encode(value).length;

/** text 中で nth 番目（0始まり）の token に付ける facet を作る。 */
function facetAt(text: string, token: string, nth: number, features: unknown[]): Facet {
	let index = -1;
	for (let i = 0; i <= nth; i++) index = text.indexOf(token, index + 1);
	if (index < 0) throw new Error(`token not found: ${token}`);
	const byteStart = bytes(text.slice(0, index));
	return { index: { byteStart, byteEnd: byteStart + bytes(token) }, features };
}

const emoji = (name: string, rkey = name) => [
	{
		$type: 'blue.moji.richtext.facet',
		did: 'did:plc:owner',
		name: `:${name}:`,
		formats: { $type: 'blue.moji.richtext.facet#formats_v1', png_128: 'bafy' },
	},
	{
		$type: 'com.suibari.nagi.richtext#bluemoji',
		ref: { uri: `at://did:plc:owner/blue.moji.collection.item/${rkey}`, cid: `cid-${rkey}` },
		did: 'did:plc:owner',
		name: `:${name}:`,
		mediaType: 'image/png',
	},
];
const mention = (did: string) => [{ $type: 'app.bsky.richtext.facet#mention', did }];

/** 当て直した facet の範囲が訳文のどの文字列を指すか。 */
const covered = (text: string, facets: Facet[]) => {
	const encoded = encoder.encode(text);
	return facets.map((facet) =>
		new TextDecoder().decode(encoded.slice(facet.index.byteStart, facet.index.byteEnd)),
	);
};
const rkeyOf = (facet: Facet) =>
	(
		facet.features.find(
			(feature) => (feature as { $type?: string }).$type === 'com.suibari.nagi.richtext#bluemoji',
		) as { ref: { uri: string } }
	).ref.uri
		.split('/')
		.pop();

describe('reapplyTranslationFacets', () => {
	it('places an emoji facet at its byte range in the translation', () => {
		const original = 'ねこ:neko:かわいい';
		const translated = 'Cat :neko: is cute';
		const facets = [facetAt(original, ':neko:', 0, emoji('neko'))];

		const result = reapplyTranslationFacets(original, facets, translated);

		expect(result).toHaveLength(1);
		expect(result[0].index).toEqual({ byteStart: 4, byteEnd: 10 });
		expect(result[0].features).toBe(facets[0].features);
		expect(covered(translated, result)).toEqual([':neko:']);
	});

	it('computes byte ranges with multibyte text before the token', () => {
		const original = ':neko:です';
		const translated = 'これは猫🐈 :neko: です';
		const result = reapplyTranslationFacets(
			original,
			[facetAt(original, ':neko:', 0, emoji('neko'))],
			translated,
		);

		const byteStart = bytes('これは猫🐈 ');
		expect(result[0].index).toEqual({ byteStart, byteEnd: byteStart + 6 });
		expect(covered(translated, result)).toEqual([':neko:']);
	});

	it('maps facets of the same name in order of appearance', () => {
		const original = 'あ:neko:い:neko:';
		const translated = ':neko: A, :neko: B';
		const facets = [
			facetAt(original, ':neko:', 1, emoji('neko', 'second')),
			facetAt(original, ':neko:', 0, emoji('neko', 'first')),
		];

		const result = reapplyTranslationFacets(original, facets, translated);

		expect(covered(translated, result)).toEqual([':neko:', ':neko:']);
		expect(result.map(rkeyOf)).toEqual(['first', 'second']);
		expect(result[1].index.byteStart).toBe(bytes(':neko: A, '));
	});

	it('maps different names independently even when word order changes', () => {
		const original = ':inu:と:neko:';
		const translated = ':neko: and :inu:';
		const result = reapplyTranslationFacets(
			original,
			[facetAt(original, ':inu:', 0, emoji('inu')), facetAt(original, ':neko:', 0, emoji('neko'))],
			translated,
		);

		expect(covered(translated, result)).toEqual([':neko:', ':inu:']);
		expect(result.map(rkeyOf)).toEqual(['neko', 'inu']);
	});

	it('leaves a token without a facet in the original as plain text', () => {
		const original = '文字の:neko:と絵文字の:neko:';
		const translated = 'the text :neko: and the emoji :neko:';
		// 2つ目だけが facet 付き。
		const facets = [facetAt(original, ':neko:', 1, emoji('neko'))];

		const result = reapplyTranslationFacets(original, facets, translated);

		expect(result).toHaveLength(1);
		expect(result[0].index.byteStart).toBe(bytes('the text :neko: and the emoji '));
	});

	it('does not apply facets to a name that had no facet at all', () => {
		const original = ':neko: と書く';
		const translated = 'write :neko:';
		expect(reapplyTranslationFacets(original, [], translated)).toEqual([]);
		expect(reapplyTranslationFacets(original, undefined, translated)).toEqual([]);
	});

	it('applies at most as many facets as the original had', () => {
		const original = ':neko:';
		const translated = ':neko: :neko: :neko:';
		const result = reapplyTranslationFacets(
			original,
			[facetAt(original, ':neko:', 0, emoji('neko'))],
			translated,
		);

		expect(result).toHaveLength(1);
		expect(result[0].index.byteStart).toBe(0);
	});

	it('applies what it can when the translation dropped or rewrote tokens', () => {
		const original = ':neko::neko:と:inu:';
		const translated = 'cat :neko: and dog';
		const result = reapplyTranslationFacets(
			original,
			[
				facetAt(original, ':neko:', 0, emoji('neko', 'a')),
				facetAt(original, ':neko:', 1, emoji('neko', 'b')),
				facetAt(original, ':inu:', 0, emoji('inu')),
			],
			translated,
		);

		expect(covered(translated, result)).toEqual([':neko:']);
		expect(result.map(rkeyOf)).toEqual(['a']);
		expect(
			reapplyTranslationFacets(original, [facetAt(original, ':inu:', 0, emoji('inu'))], 'a dog'),
		).toEqual([]);
	});

	it('reapplies mentions', () => {
		const original = '@alice.bsky.social さんこんにちは';
		const translated = 'Hello, @alice.bsky.social.';
		const result = reapplyTranslationFacets(
			original,
			[facetAt(original, '@alice.bsky.social', 0, mention('did:plc:alice'))],
			translated,
		);

		expect(covered(translated, result)).toEqual(['@alice.bsky.social']);
		expect(result[0].features).toEqual(mention('did:plc:alice'));
	});

	it('does not place a mention inside a longer handle or an address', () => {
		const original = '@alice.bsky.social へ';
		const facets = [facetAt(original, '@alice.bsky.social', 0, mention('did:plc:alice'))];

		expect(reapplyTranslationFacets(original, facets, 'to @alice.bsky.social.example')).toEqual([]);
		expect(reapplyTranslationFacets(original, facets, 'mail bob@alice.bsky.social')).toEqual([]);
		expect(
			covered(
				'mail bob@alice.bsky.social, then @alice.bsky.social',
				reapplyTranslationFacets(
					original,
					facets,
					'mail bob@alice.bsky.social, then @alice.bsky.social',
				),
			),
		).toEqual(['@alice.bsky.social']);
	});

	it('does not reapply link or tag facets', () => {
		const original = 'https://example.com #ねこ';
		const translated = 'https://example.com #ねこ';
		const result = reapplyTranslationFacets(
			original,
			[
				facetAt(original, 'https://example.com', 0, [
					{ $type: 'app.bsky.richtext.facet#link', uri: 'https://example.com' },
				]),
				facetAt(original, '#ねこ', 0, [{ $type: 'app.bsky.richtext.facet#tag', tag: 'ねこ' }]),
			],
			translated,
		);

		expect(result).toEqual([]);
	});

	it('ignores facets outside the original text', () => {
		const result = reapplyTranslationFacets(
			':neko:',
			[{ index: { byteStart: 10, byteEnd: 16 }, features: emoji('neko') }],
			':neko:',
		);
		expect(result).toEqual([]);
	});
});
