import { describe, expect, it } from 'vitest';
import type { EmojiView } from '$lib/api/types';
import {
	authorLine,
	cardDetail,
	rememberCardExplanations,
	SIMILAR_SIZE,
	visibleSimilar,
} from './emojiCard';
import { emojiExplanations } from './explanations';

const emoji = (name: string, did = 'did:plc:maker'): EmojiView => ({
	uri: `at://${did}/blue.moji.collection.item/${name}`,
	cid: `bafy-${name}`,
	did,
	name: `:${name}:`,
	url: `/api/emoji-asset/${name}`,
	mediaType: 'image/png',
});
const explanation = {
	short: { ja: '短い', en: 'short' },
	long: { ja: '長い', en: 'long' },
};
const nobody = () => false;

describe('authorLine（EMOJI-16）', () => {
	const author = {
		did: 'did:plc:author',
		handle: 'author.example',
		displayName: '作者さん',
		avatar: '/api/blob/did%3Aplc%3Aauthor/bafy',
	};

	it('表示名とアバターがあれば、その4項目だけを持ち込む', () => {
		expect(authorLine({ ...author, description: '自己紹介', level: 3 } as never, nobody)).toEqual({
			kind: 'actor',
			actor: author,
		});
	});

	it('表示名が無ければ handle だけで出す', () => {
		expect(authorLine({ did: author.did, handle: author.handle }, nobody)).toEqual({
			kind: 'actor',
			actor: { did: author.did, handle: author.handle },
		});
	});

	it('停止・凍結は名前も顔も出さず、停止中とだけ示す。知らない状態も同じ', () => {
		for (const accountStatus of ['deactivated', 'takendown', 'suspended', 'somethingNew'])
			expect(authorLine({ ...author, accountStatus }, nobody)).toEqual({ kind: 'inactive' });
	});

	it('削除済み・handle未解決なら作者行を出さない（DIDを出さない）', () => {
		expect(authorLine({ did: author.did }, nobody)).toBeUndefined();
		expect(authorLine({ did: author.did, handle: author.did }, nobody)).toBeUndefined();
		expect(authorLine({ did: author.did, handle: 'handle.invalid' }, nobody)).toBeUndefined();
		expect(authorLine(undefined, nobody)).toBeUndefined();
	});

	it('ミュートした相手は、停止中でも作者行を出さない', () => {
		const muted = (did: string) => did === author.did;
		expect(authorLine(author, muted)).toBeUndefined();
		expect(authorLine({ did: author.did, accountStatus: 'suspended' }, muted)).toBeUndefined();
	});
});

describe('visibleSimilar（EMOJI-17）', () => {
	it('並べ替えず、回数や順位など知らない項目を持ち込まない', () => {
		const raw = ['c', 'a', 'b'].map((name, i) => ({
			emoji: emoji(name),
			explanation,
			count: 10 - i,
			rank: i + 1,
		}));
		const items = visibleSimilar(raw, emoji('self').uri, nobody);
		expect(items.map((item) => item.emoji.name)).toEqual([':c:', ':a:', ':b:']);
		expect(items[0]).toEqual({ emoji: emoji('c'), explanation });
		expect(Object.keys(items[0]).sort()).toEqual(['emoji', 'explanation']);
	});

	it('自身・ミュートした絵文字・ミュートした相手の絵文字を除き、5個までにする', () => {
		const raw = [
			emoji('self'),
			emoji('muted'),
			emoji('byMuted', 'did:plc:muted'),
			...Array.from({ length: 7 }, (_, i) => emoji(`s${i}`)),
		].map((value) => ({ emoji: value }));
		const items = visibleSimilar(
			raw,
			emoji('self').uri,
			(value) => value.name === ':muted:' || value.did === 'did:plc:muted',
		);
		expect(items).toHaveLength(SIMILAR_SIZE);
		expect(items.map((item) => item.emoji.name)).toEqual([':s0:', ':s1:', ':s2:', ':s3:', ':s4:']);
	});

	it('壊れた要素や空の応答は空にする', () => {
		expect(visibleSimilar(undefined, 'x', nobody)).toEqual([]);
		expect(visibleSimilar([null, {}, { emoji: {} }], 'x', nobody)).toEqual([]);
	});
});

describe('cardDetail', () => {
	it('作者・解説・似た絵文字だけを取り出す', () => {
		const detail = cardDetail(
			{
				emoji: emoji('self'),
				author: { did: 'did:plc:maker', handle: 'maker.example' },
				explanation,
				similar: [{ emoji: emoji('near') }],
			},
			emoji('self').uri,
			{ mutedActor: nobody, hidden: nobody },
		);
		expect(detail).toEqual({
			author: { kind: 'actor', actor: { did: 'did:plc:maker', handle: 'maker.example' } },
			explanation,
			similar: [{ emoji: emoji('near'), explanation: undefined }],
		});
	});
});

describe('rememberCardExplanations（#480）', () => {
	it('開いた絵文字と似た絵文字の短い版を、ホバーの版にも反映する', () => {
		const old = { ja: '古い', en: 'old' };
		for (const name of ['self', 'near', 'plain']) emojiExplanations.remember(emoji(name).uri, old);
		rememberCardExplanations(emoji('self').uri, {
			author: { did: 'did:plc:maker' },
			explanation,
			similar: [{ emoji: emoji('near'), explanation }, { emoji: emoji('plain') }],
		});
		expect(emojiExplanations.cached(emoji('self').uri)).toEqual(explanation.short);
		expect(emojiExplanations.cached(emoji('near').uri)).toEqual(explanation.short);
		expect(emojiExplanations.cached(emoji('plain').uri)).toBeNull();
	});

	it('応答が無ければ、ホバーの版を消さない', () => {
		const old = { ja: '古い', en: 'old' };
		emojiExplanations.remember(emoji('kept').uri, old);
		rememberCardExplanations(emoji('kept').uri, undefined);
		expect(emojiExplanations.cached(emoji('kept').uri)).toEqual(old);
	});
});
