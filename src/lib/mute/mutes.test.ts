import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as appview from '$lib/api/appview';
import type { MutesView } from '$lib/api/types';
import { session } from '$lib/oauth/session.svelte';
import {
	operatorHiddenEmojiCacheKey,
	operatorHiddenEmojis,
} from '$lib/emoji/operatorHidden.svelte';
import { hiddenEmojiCacheKey } from './hiddenEmojiCache';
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
		mutes.contents = [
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

describe('通報して非表示にした絵文字の端末の控え（MOD-06）', () => {
	const DID = 'did:plc:viewer';
	const URI = 'at://did:plc:a/blue.moji.collection.item/okotta';

	let storage: Map<string, string>;
	beforeEach(() => {
		storage = new Map();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => storage.set(key, value),
			removeItem: (key: string) => storage.delete(key),
		});
	});
	afterEach(() => {
		mutes.clear();
		session.set(null);
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('一覧が届く前から控えで除き、届いたら一覧で控えを置き換える', async () => {
		localStorage.setItem(hiddenEmojiCacheKey(DID), JSON.stringify([URI]));
		session.set({ did: DID } as never);
		let resolve!: (value: MutesView) => void;
		vi.spyOn(appview, 'getMutes').mockReturnValue(new Promise((r) => (resolve = r)));
		const loading = mutes.load();
		expect(mutes.hidesEmoji(URI)).toBe(true);
		resolve({ actors: [], tags: [], contents: [] });
		await loading;
		expect(mutes.hidesEmoji(URI)).toBe(false);
		expect(localStorage.getItem(hiddenEmojiCacheKey(DID))).toBeNull();
	});

	it('一覧の取得に失敗しても控えで除き続ける', async () => {
		localStorage.setItem(hiddenEmojiCacheKey(DID), JSON.stringify([URI]));
		session.set({ did: DID } as never);
		vi.spyOn(appview, 'getMutes').mockRejectedValue(new Error('offline'));
		await mutes.load();
		expect(mutes.hidesEmoji(URI)).toBe(true);
	});

	it('一覧が届いたら控えに書く', async () => {
		session.set({ did: DID } as never);
		vi.spyOn(appview, 'getMutes').mockResolvedValue({
			actors: [],
			tags: [],
			contents: [{ subjectType: 'emoji', subject: URI, createdAt: '2026-12-04T00:00:00Z' }],
		});
		await mutes.load();
		expect(JSON.parse(localStorage.getItem(hiddenEmojiCacheKey(DID)) ?? '[]')).toEqual([URI]);
	});

	it('メニューから絵文字ミュートすると、すぐ除いて控えに足す（EMOJI-07）', async () => {
		const OTHER = 'at://did:plc:a/blue.moji.collection.item/other';
		localStorage.setItem(hiddenEmojiCacheKey(DID), JSON.stringify([OTHER]));
		session.set({ did: DID } as never);
		vi.spyOn(appview, 'getMutes').mockRejectedValue(new Error('offline'));
		await mutes.load();
		const setMute = vi.spyOn(appview, 'setMute').mockResolvedValue(undefined as never);
		const emoji = {
			uri: URI,
			cid: 'c',
			did: 'did:plc:a',
			name: 'okotta',
			url: 'u',
			mediaType: 'image/png',
		} as const;
		const saving = mutes.muteEmoji(emoji);
		expect(mutes.hidesEmoji(URI)).toBe(true);
		await saving;
		expect(setMute).toHaveBeenCalledWith('emoji', URI, true);
		// 一覧が届く前でも、前の控えを落とさない。
		expect(JSON.parse(localStorage.getItem(hiddenEmojiCacheKey(DID)) ?? '[]').sort()).toEqual(
			[OTHER, URI].sort(),
		);
	});

	it('絵文字ミュートの保存に失敗したら元に戻す（EMOJI-07）', async () => {
		session.set({ did: DID } as never);
		vi.spyOn(appview, 'getMutes').mockResolvedValue({ actors: [], tags: [], contents: [] });
		await mutes.load();
		vi.spyOn(appview, 'setMute').mockRejectedValue(new Error('offline'));
		const emoji = {
			uri: URI,
			cid: 'c',
			did: 'did:plc:a',
			name: 'okotta',
			url: 'u',
			mediaType: 'image/png',
		} as const;
		await expect(mutes.muteEmoji(emoji)).rejects.toThrow('offline');
		expect(mutes.hidesEmoji(URI)).toBe(false);
	});

	it.each(['list', 'save'] as const)(
		'保存前の一覧を受け取ってもミュートと端末の控えが残る（先に完了: %s）',
		async (first) => {
			const listResult = Promise.withResolvers<MutesView>();
			const saveResult = Promise.withResolvers<Awaited<ReturnType<typeof appview.setMute>>>();
			vi.spyOn(appview, 'getMutes').mockReturnValue(listResult.promise);
			vi.spyOn(appview, 'setMute').mockReturnValue(saveResult.promise);
			session.set({ did: DID } as never);
			const emoji = {
				uri: URI,
				cid: 'c',
				did: 'did:plc:a',
				name: 'okotta',
				url: 'u',
				mediaType: 'image/png',
			} as const;
			const loading = mutes.load();
			const saving = mutes.muteEmoji(emoji);
			const finishList = () => listResult.resolve({ actors: [], tags: [], contents: [] });
			const finishSave = () => saveResult.resolve(undefined as never);

			if (first === 'list') {
				finishList();
				await loading;
				expect(mutes.hidesEmoji(URI)).toBe(true);
				finishSave();
			} else {
				finishSave();
				await saving;
				finishList();
			}
			await Promise.all([loading, saving]);

			expect(mutes.hidesEmoji(URI)).toBe(true);
			expect(mutes.contents).toEqual([expect.objectContaining({ subject: URI })]);
			expect(localStorage.getItem(hiddenEmojiCacheKey(DID))).toBe(JSON.stringify([URI]));
		},
	);

	it('片方の保存が失敗しても別の絵文字のミュートと端末の控えは残る', async () => {
		const otherUri = 'at://did:plc:a/blue.moji.collection.item/other';
		const failure = Promise.withResolvers<Awaited<ReturnType<typeof appview.setMute>>>();
		vi.spyOn(appview, 'setMute')
			.mockReturnValueOnce(failure.promise)
			.mockResolvedValueOnce(undefined as never);
		session.set({ did: DID } as never);
		const emoji = {
			uri: URI,
			cid: 'c',
			did: 'did:plc:a',
			name: 'okotta',
			url: 'u',
			mediaType: 'image/png',
		} as const;
		const rejected = expect(mutes.muteEmoji(emoji)).rejects.toThrow('offline');
		await mutes.muteEmoji({ ...emoji, uri: otherUri });
		expect(localStorage.getItem(hiddenEmojiCacheKey(DID))).toBe(JSON.stringify([otherUri]));
		failure.reject(new Error('offline'));
		await rejected;

		expect(mutes.hidesEmoji(URI)).toBe(false);
		expect(mutes.hidesEmoji(otherUri)).toBe(true);
	});

	it('解除が完了してから古い一覧が届いても同じ絵文字を再びミュートしない', async () => {
		const item = { subjectType: 'emoji', subject: URI, createdAt: '2026-12-04T00:00:00Z' } as const;
		const staleView = { actors: [], tags: [], contents: [item] };
		const listResult = Promise.withResolvers<MutesView>();
		vi.spyOn(appview, 'getMutes')
			.mockResolvedValueOnce(staleView)
			.mockReturnValueOnce(listResult.promise);
		vi.spyOn(appview, 'setMute').mockResolvedValue(undefined as never);
		session.set({ did: DID } as never);
		await mutes.load();
		const loading = mutes.load();
		await mutes.unmuteContent(item);
		listResult.resolve(staleView);
		await loading;

		expect(mutes.hidesEmoji(URI)).toBe(false);
		expect(localStorage.getItem(hiddenEmojiCacheKey(DID))).toBeNull();
	});

	it.each(['fulfilled', 'rejected'] as const)(
		'uses the latest list when the earlier read is %s',
		async (outcome) => {
			const earlier = Promise.withResolvers<MutesView>();
			session.set({ did: DID } as never);
			vi.spyOn(appview, 'getMutes')
				.mockReturnValueOnce(earlier.promise)
				.mockResolvedValueOnce({ actors: [], tags: ['current'], contents: [] });
			const pending = mutes.load();
			await mutes.load();
			if (outcome === 'fulfilled') earlier.resolve({ actors: [], tags: ['earlier'], contents: [] });
			else earlier.reject(new Error('offline'));
			await pending;

			expect(mutes.loaded).toBe(true);
			expect(mutes.tags).toEqual(['current']);
		},
	);

	it('keeps the same DID’s confirmed emoji cache while starting a new session', async () => {
		const initial = Promise.withResolvers<MutesView>();
		localStorage.setItem(hiddenEmojiCacheKey(DID), JSON.stringify([URI]));
		session.set({ did: DID } as never);
		vi.spyOn(appview, 'getMutes').mockReturnValueOnce(initial.promise);
		const pending = mutes.load();

		session.set({ did: DID } as never);
		expect(mutes.loaded).toBe(false);
		expect(mutes.hidesEmoji(URI)).toBe(true);
		initial.resolve({ actors: [], tags: [], contents: [] });
		await pending;

		expect(mutes.loaded).toBe(false);
		expect(mutes.hidesEmoji(URI)).toBe(true);
		expect(localStorage.getItem(hiddenEmojiCacheKey(DID))).toBe(JSON.stringify([URI]));
	});

	it.each(['fulfilled', 'rejected'] as const)(
		'keeps the current session’s pending save when the earlier save is %s',
		async (outcome) => {
			const earlier = Promise.withResolvers<{ muted: boolean }>();
			const current = Promise.withResolvers<{ muted: boolean }>();
			session.set({ did: DID } as never);
			const version = mutes.version;
			vi.spyOn(appview, 'setMute')
				.mockReturnValueOnce(earlier.promise)
				.mockReturnValueOnce(current.promise);
			const firstSave = mutes.toggleTag('shared', true);
			expect(mutes.pending).toEqual(['shared']);

			session.set({ did: 'did:plc:other' } as never);
			vi.spyOn(appview, 'getMutes').mockResolvedValueOnce({
				actors: [],
				tags: ['current'],
				contents: [],
			});
			await mutes.load();
			const currentSave = mutes.toggleTag('shared', true);
			if (outcome === 'fulfilled') {
				earlier.resolve({ muted: true });
				await firstSave;
			} else {
				earlier.reject(new Error('offline'));
				await expect(firstSave).rejects.toThrow('offline');
			}

			expect(mutes.tags).toEqual(['current', 'shared']);
			expect(mutes.pending).toEqual(['shared']);
			expect(mutes.version).toBe(version);
			current.resolve({ muted: true });
			await currentSave;
			expect(mutes.pending).toEqual([]);
			expect(mutes.version).toBe(version + 1);
		},
	);

	it('preserves the latest operator lookup for an emoji and its account cache', async () => {
		const earlier = Promise.withResolvers<{ uris: string[] }>();
		session.set({ did: DID } as never);
		vi.spyOn(appview, 'getOperatorHiddenEmojis')
			.mockReturnValueOnce(earlier.promise)
			.mockResolvedValueOnce({ uris: [URI] });
		const pending = operatorHiddenEmojis.refresh([URI]);
		await operatorHiddenEmojis.refresh([URI], { force: true });
		earlier.resolve({ uris: [] });
		await pending;
		expect(operatorHiddenEmojis.has(URI)).toBe(true);
		expect(localStorage.getItem(operatorHiddenEmojiCacheKey(DID))).toBe(JSON.stringify([URI]));

		session.set({ did: 'did:plc:other' } as never);
		expect(operatorHiddenEmojis.has(URI)).toBe(false);
	});
});
