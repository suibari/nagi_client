import { describe, expect, it } from 'vitest';
import type {
	EmojiCommentView,
	EmojiExplanationUpdateView,
	ReplacedEmojiExplanation,
} from '$lib/api/types';
import { buildCommentEntries, coversEmojiComments } from './comments';

const comment = (rkey: string, did = 'did:plc:alice'): EmojiCommentView => ({
	$type: 'com.suibari.nagi.getEmojiComments#commentView',
	uri: `at://${did}/com.suibari.nagi.emojiExplanationComment/${rkey}`,
	cid: `bafy-${rkey}`,
	author: { did, handle: 'alice.test' },
	text: rkey,
	langs: ['ja'],
	createdAt: '2026-12-20T00:00:00.000Z',
});
const version = (cid: string, extra: Partial<ReplacedEmojiExplanation> = {}) => ({
	cid,
	publishedAt: '2026-12-01T00:00:00.000Z',
	replacedAt: '2026-12-10T00:00:00.000Z',
	withdrawn: false,
	previousImage: false,
	...extra,
});
const update = (
	updatedAt: string,
	...replaced: ReplacedEmojiExplanation[]
): EmojiExplanationUpdateView => ({
	$type: 'com.suibari.nagi.getEmojiComments#explanationUpdate',
	updatedAt,
	replaced,
});
const shape = (entries: ReturnType<typeof buildCommentEntries>) =>
	entries.map((entry) =>
		entry.kind === 'comment'
			? `${entry.pending ? 'pending:' : ''}${entry.comment.text}`
			: `update:${entry.update.replaced.map((v) => v.cid).join(',')}`,
	);

describe('buildCommentEntries (EMOJI-17・EMOJI-18)', () => {
	it('keeps the AppView order with separators between and after comments', () => {
		const entries = buildCommentEntries([
			{ items: [comment('a'), update('2026-12-10', version('v1')), comment('b')] },
			{ items: [comment('c'), update('2026-12-20', version('v2'))] },
		]);
		expect(shape(entries)).toEqual(['a', 'update:v1', 'b', 'c', 'update:v2']);
	});

	it('drops unknown item types and empty separators', () => {
		const entries = buildCommentEntries([
			{
				items: [
					comment('a'),
					{ $type: 'com.suibari.nagi.getEmojiComments#somethingNew' },
					update('2026-12-10'),
					comment('b'),
				],
			},
		]);
		expect(shape(entries)).toEqual(['a', 'b']);
	});

	it('merges separators that become adjacent after hiding muted authors, newest first', () => {
		const entries = buildCommentEntries(
			[
				{
					items: [
						comment('a'),
						update('2026-12-05', version('v1')),
						comment('muted', 'did:plc:muted'),
						update('2026-12-10', version('v2', { withdrawn: true })),
						comment('b'),
					],
				},
			],
			[],
			(c) => c.author.did === 'did:plc:muted',
		);
		expect(shape(entries)).toEqual(['a', 'update:v2,v1', 'b']);
		const merged = entries[1];
		expect(merged.kind === 'update' && merged.update.updatedAt).toBe('2026-12-10');
	});

	it('does not lead with a separator when the first comment is hidden', () => {
		const entries = buildCommentEntries(
			[
				{
					items: [
						comment('muted', 'did:plc:muted'),
						update('2026-12-05', version('v1')),
						comment('a'),
					],
				},
			],
			[],
			(c) => c.author.did === 'did:plc:muted',
		);
		expect(shape(entries)).toEqual(['a']);
	});

	it('appends pending own comments after the trailing separator until the AppView lists them', () => {
		const mine = comment('mine', 'did:plc:me');
		const before = buildCommentEntries(
			[{ items: [comment('a'), update('2026-12-10', version('v1'))] }],
			[mine],
		);
		expect(shape(before)).toEqual(['a', 'update:v1', 'pending:mine']);

		const after = buildCommentEntries([{ items: [comment('a'), mine] }], [mine]);
		expect(shape(after)).toEqual(['a', 'mine']);
	});

	it('merges separators around a comment deleted on this screen', () => {
		const entries = buildCommentEntries(
			[
				{
					items: [
						comment('a'),
						update('2026-12-05', version('v1')),
						comment('gone'),
						update('2026-12-10', version('v2')),
						comment('b'),
					],
				},
			],
			[],
			(c) => c.text === 'gone',
		);
		expect(shape(entries)).toEqual(['a', 'update:v2,v1', 'b']);
	});

	it('shows only pending comments when the AppView has none yet', () => {
		expect(shape(buildCommentEntries([{ items: [] }], [comment('mine')]))).toEqual([
			'pending:mine',
		]);
	});

	it('keeps one entry per explanation version and treats any withdrawn copy as withdrawn', () => {
		const entries = buildCommentEntries([
			{
				items: [
					comment('a'),
					update('2026-12-10', version('A'), version('B'), version('A', { withdrawn: true })),
					comment('b'),
				],
			},
		]);
		const separator = entries[1];
		expect(separator.kind).toBe('update');
		if (separator.kind !== 'update') return;
		expect(separator.update.replaced.map((v) => [v.cid, v.withdrawn])).toEqual([
			['A', true],
			['B', false],
		]);
	});

	it('does not repeat a comment that appears on two pages', () => {
		const entries = buildCommentEntries([
			{ items: [comment('a')] },
			{ items: [comment('a'), comment('b')] },
		]);
		expect(shape(entries)).toEqual(['a', 'b']);
	});
});

describe('coversEmojiComments (AUTH-03)', () => {
	it('accepts the expanded permission set and the explicit scope', () => {
		expect(
			coversEmojiComments(
				'atproto repo?collection=com.suibari.nagi.post&collection=com.suibari.nagi.emojiExplanationComment',
			),
		).toBe(true);
		expect(coversEmojiComments('atproto repo:com.suibari.nagi.emojiExplanationComment')).toBe(true);
	});

	it('rejects sessions without the collection or without delete', () => {
		expect(coversEmojiComments('atproto repo?collection=com.suibari.nagi.post')).toBe(false);
		expect(
			coversEmojiComments('atproto repo:com.suibari.nagi.emojiExplanationComment?action=create'),
		).toBe(false);
		expect(coversEmojiComments('')).toBe(false);
	});
});
