import { describe, expect, it } from 'vitest';
import {
	EMOJI_COMMENT_MAX_BYTES,
	EMOJI_COMMENT_MAX_GRAPHEMES,
	countEmojiCommentGraphemes,
	emojiCommentTextStatus,
	normalizeEmojiCommentText,
} from './commentText';
import { EMOJI_COMMENT_TEXT_CASES } from './commentTextCases';

// AppView（nagi-lexicon の emojiCommentText.test.ts）と同じケースを全件通し、数え方の一致を確かめる。
describe('emoji comment text (EMOJI-19)', () => {
	for (const testCase of EMOJI_COMMENT_TEXT_CASES) {
		it(`共通ケース: ${testCase.name}`, () => {
			expect(countEmojiCommentGraphemes(testCase.text)).toBe(testCase.graphemes);
			const status = emojiCommentTextStatus(testCase.text);
			expect(status.graphemes).toBe(testCase.graphemes);
			expect(status.ok).toBe(testCase.ok);
			expect(status.reason).toBe(testCase.reason);
		});
	}

	it('共通ケースは 150/151 の境目と各理由をすべて含む', () => {
		const counts = new Set(EMOJI_COMMENT_TEXT_CASES.map((c) => c.graphemes));
		expect(counts.has(EMOJI_COMMENT_MAX_GRAPHEMES)).toBe(true);
		expect(counts.has(EMOJI_COMMENT_MAX_GRAPHEMES + 1)).toBe(true);
		const reasons = new Set(EMOJI_COMMENT_TEXT_CASES.map((c) => c.reason));
		for (const reason of ['empty', 'tooLong', 'tooManyBytes', undefined])
			expect(reasons.has(reason as never)).toBe(true);
		const names = EMOJI_COMMENT_TEXT_CASES.map((c) => c.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it('上限は AppView の lexicon と同じ', () => {
		expect(EMOJI_COMMENT_MAX_GRAPHEMES).toBe(150);
		expect(EMOJI_COMMENT_MAX_BYTES).toBe(1500);
	});

	it('正規化は NFC と前後の空白だけで、途中は変えない', () => {
		expect(normalizeEmojiCommentText(' é \n é ')).toBe('é \n é');
	});
});
