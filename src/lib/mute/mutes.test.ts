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

	it('ミュートが無ければ同じ配列を返す', () => {
		const emojis = [{ did: 'did:plc:friend', name: ':b:' }];
		expect(withoutMutedEmojis(emojis)).toBe(emojis);
	});
});
