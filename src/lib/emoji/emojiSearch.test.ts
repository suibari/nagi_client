import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmojiView } from '$lib/api/types';

const view = (did: string, name: string): EmojiView => ({
	uri: `at://${did}/blue.moji.collection.item/${name}`,
	cid: 'cid',
	did,
	name: `:${name}:`,
	url: `/api/emoji-asset/${name}`,
	mediaType: 'image/png',
});

const remote = vi.hoisted(() => ({ emojis: [] as EmojiView[] }));
vi.mock('$lib/api/appview', () => ({
	searchEmojis: vi.fn(async () => ({ emojis: remote.emojis })),
}));
vi.mock('$lib/atproto/bluemoji', () => ({
	displayEmojiName: (name: string) => name.replace(/^:|:$/g, ''),
	listMyBluemoji: vi.fn(async () => [{ ...view('did:plc:me', 'neko-mine'), adultOnly: false }]),
}));
vi.mock('$lib/oauth/session.svelte', async () => {
	const { writable } = await import('svelte/store');
	return { session: writable({ did: 'did:plc:me' }) };
});

const { searchEmojiSuggestions } = await import('./emojiSearch');
const { mutes } = await import('$lib/mute/mutes.svelte');

describe('searchEmojiSuggestions', () => {
	afterEach(() => mutes.clear());

	it('AppViewの候補に無い本人の絵文字も、本人の候補に出す（EMOJI-02）', async () => {
		remote.emojis = [view('did:plc:friend', 'neko-friend')];
		const result = await searchEmojiSuggestions({
			q: 'neko',
			limit: 10,
			includeUnicode: false,
			locale: 'ja',
		});
		expect(result.custom.map((emoji) => emoji.name)).toEqual([':neko-mine:', ':neko-friend:']);
	});

	it('ミュートした相手の絵文字を候補から除く（PROFILE-05）', async () => {
		remote.emojis = [view('did:plc:friend', 'neko-friend'), view('did:plc:muted', 'neko-muted')];
		mutes.actors = [{ did: 'did:plc:muted', handle: 'muted.test' }];
		const result = await searchEmojiSuggestions({
			q: 'neko',
			limit: 10,
			includeUnicode: false,
			locale: 'ja',
		});
		expect(result.custom.map((emoji) => emoji.name)).toEqual([':neko-mine:', ':neko-friend:']);
	});
});
