import { afterEach, describe, expect, it } from 'vitest';
import type { EmojiView } from '$lib/api/types';
import { mutes } from '$lib/mute/mutes.svelte';
import { assistEmojiMeaning, pickAssistEmoji } from './assistEmoji';

const emoji = (rkey: string, extra: Partial<EmojiView> = {}): EmojiView => ({
	uri: `at://did:plc:a/blue.moji.collection.item/${rkey}`,
	cid: 'cid',
	did: 'did:plc:a',
	name: `:${rkey}:`,
	url: 'https://example.test/e.png',
	mediaType: 'image/png',
	...extra,
});
const explanation = { ja: '空を見上げる気持ちです。', en: 'Looking up at the sky.' };

describe('pickAssistEmoji', () => {
	afterEach(() => mutes.clear());

	it('書き進めているときだけ、候補を1件出す（POST-16）', () => {
		const sora = emoji('sora');
		const result = { emojis: [{ emoji: sora, explanation }, { emoji: emoji('kumo') }] };
		expect(pickAssistEmoji(result, 'affirm')).toEqual({ emoji: sora, explanation });
		expect(pickAssistEmoji(result, 'question')).toBeUndefined();
	});

	it('候補が無い・項目を返さない AppView では出さない（API-38）', () => {
		expect(pickAssistEmoji({ emojis: [] }, 'affirm')).toBeUndefined();
		expect(pickAssistEmoji({}, 'affirm')).toBeUndefined();
	});

	it('ミュートした絵文字・ミュートした相手の絵文字・全体非表示の絵文字は出さない', () => {
		const muted = emoji('muted');
		mutes.contents = [
			{ subjectType: 'emoji', subject: muted.uri, createdAt: '2026-12-22T00:00:00Z' },
		];
		mutes.actors = [{ did: 'did:plc:muted', handle: 'muted.test' }];
		expect(pickAssistEmoji({ emojis: [{ emoji: muted }] }, 'affirm')).toBeUndefined();
		expect(
			pickAssistEmoji({ emojis: [{ emoji: emoji('other', { did: 'did:plc:muted' }) }] }, 'affirm'),
		).toBeUndefined();
		expect(
			pickAssistEmoji({ emojis: [{ emoji: emoji('hidden', { operatorHidden: true }) }] }, 'affirm'),
		).toBeUndefined();
	});
});

describe('assistEmojiMeaning', () => {
	it('表示言語の意味を出し、無ければ他方の言語で代えない', () => {
		const choice = { emoji: emoji('sora'), explanation };
		expect(assistEmojiMeaning(choice, 'ja')).toBe('空を見上げる気持ちです。');
		expect(assistEmojiMeaning(choice, 'en')).toBe('Looking up at the sky.');
		expect(assistEmojiMeaning({ emoji: emoji('sora') }, 'en')).toBeNull();
		expect(
			assistEmojiMeaning({ emoji: emoji('sora'), explanation: { ja: '空です。', en: ' ' } }, 'en'),
		).toBeNull();
	});
});
