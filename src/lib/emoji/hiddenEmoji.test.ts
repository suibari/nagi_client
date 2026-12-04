import { afterEach, describe, expect, it } from 'vitest';
import type { EmojiView, ReactionView } from '$lib/api/types';
import { mutes } from '$lib/mute/mutes.svelte';
import { visibleNotifications, visibleReactions, withoutMutedChoices } from './hiddenEmoji';

const emoji = (rkey: string, extra: Partial<EmojiView> = {}): EmojiView => ({
	uri: `at://did:plc:a/blue.moji.collection.item/${rkey}`,
	cid: 'cid',
	did: 'did:plc:a',
	name: rkey,
	url: 'https://example.test/e.png',
	mediaType: 'image/png',
	...extra,
});
const muteEmoji = (target: EmojiView) => {
	mutes.contents = [
		{ subjectType: 'emoji', subject: target.uri, createdAt: '2026-12-04T00:00:00Z' },
	];
};
const reaction = (bluemoji: EmojiView | undefined, reactedByMe = false): ReactionView => ({
	emoji: bluemoji?.name ?? '👍',
	...(bluemoji ? { bluemoji } : {}),
	reactors: [],
	reactedByMe,
});
const byMe = (r: ReactionView) => Boolean(r.reactedByMe);

describe('visibleReactions', () => {
	afterEach(() => mutes.clear());

	it('ミュートした絵文字のリアクションは、自分が付けたものも除く（MOD-06）', () => {
		const okotta = emoji('okotta');
		muteEmoji(okotta);
		const shown = visibleReactions(
			[reaction(okotta, true), reaction(emoji('smile')), reaction(undefined)],
			byMe,
		);
		expect(shown.map((r) => r.emoji)).toEqual(['smile', '👍']);
	});

	it('全体非表示の絵文字は、自分が付けたものだけ残す（MOD-07）', () => {
		const hidden = emoji('bad', { operatorHidden: true });
		expect(visibleReactions([reaction(hidden)], byMe)).toEqual([]);
		expect(visibleReactions([reaction(hidden, true)], byMe)).toHaveLength(1);
	});

	it('除くものが無ければ同じ配列を返す', () => {
		const list = [reaction(emoji('smile'))];
		expect(visibleReactions(list, byMe)).toBe(list);
	});
});

describe('withoutMutedChoices', () => {
	afterEach(() => mutes.clear());

	it('ミュートしたカスタム絵文字だけを除く', () => {
		const okotta = emoji('okotta');
		muteEmoji(okotta);
		const choices = [
			{ kind: 'custom' as const, emoji: okotta },
			{ kind: 'unicode' as const, emoji: '😀' },
			{ kind: 'custom' as const, emoji: emoji('smile') },
		];
		expect(withoutMutedChoices(choices)).toEqual([choices[1], choices[2]]);
	});
});

describe('visibleNotifications', () => {
	afterEach(() => mutes.clear());

	it('まとめた通知から出さない絵文字を除き、全部消えたら通知ごと除く', () => {
		const okotta = emoji('okotta');
		const smile = emoji('smile');
		muteEmoji(okotta);
		type Item = Parameters<typeof visibleNotifications>[0][number];
		const mixed: Item = {
			type: 'reaction',
			reaction: { emoji: 'okotta', bluemoji: okotta },
			reactions: [
				{ emoji: 'smile', bluemoji: smile },
				{ emoji: 'okotta', bluemoji: okotta },
			],
		};
		const only: Item = { type: 'reaction', reaction: { emoji: 'okotta', bluemoji: okotta } };
		const reply: Item = { type: 'reply' };
		const shown = visibleNotifications([mixed, only, reply]);
		expect(shown).toHaveLength(2);
		expect(shown[0].reaction?.emoji).toBe('smile');
		expect(shown[0].reactions?.map((r) => r.emoji)).toEqual(['smile']);
		expect(shown[1]).toBe(reply);
	});

	it('全体非表示の絵文字のリアクション通知を除く（MOD-07）', () => {
		const bad = emoji('bad', { operatorHidden: true });
		expect(
			visibleNotifications([{ type: 'reaction', reaction: { emoji: 'bad', bluemoji: bad } }]),
		).toEqual([]);
	});
});
