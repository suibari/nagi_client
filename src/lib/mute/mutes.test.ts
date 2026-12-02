import { afterEach, describe, expect, it } from 'vitest';
import { mutes, withoutMutedEmojis } from './mutes.svelte';

describe('withoutMutedEmojis', () => {
	afterEach(() => mutes.clear());

	it('ミュートした相手の絵文字を候補から除く', () => {
		mutes.actors = [{ did: 'did:plc:muted', handle: 'muted.test' }];
		const emojis = [
			{ did: 'did:plc:muted', name: ':a:' },
			{ did: 'did:plc:friend', name: ':b:' },
		];
		expect(withoutMutedEmojis(emojis).map((emoji) => emoji.name)).toEqual([':b:']);
	});

	it('通報して自分にだけ見えなくした絵文字も候補から除く（MOD-06）', () => {
		mutes.reportHides = [
			{ subjectType: 'emoji', subject: 'at://did:plc:a/e/x', createdAt: '2026-12-03T00:00:00Z' },
		];
		const emojis = [
			{ did: 'did:plc:a', uri: 'at://did:plc:a/e/x', name: ':x:' },
			{ did: 'did:plc:a', uri: 'at://did:plc:a/e/y', name: ':y:' },
		];
		expect(withoutMutedEmojis(emojis).map((emoji) => emoji.name)).toEqual([':y:']);
		expect(mutes.hidesEmoji('at://did:plc:a/e/x')).toBe(true);
	});

	it('ミュートが無ければ同じ配列を返す', () => {
		const emojis = [{ did: 'did:plc:friend', name: ':b:' }];
		expect(withoutMutedEmojis(emojis)).toBe(emojis);
	});
});
