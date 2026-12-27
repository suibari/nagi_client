import { beforeEach, describe, expect, it, vi } from 'vitest';

const did = vi.hoisted(() => 'did:plc:account-data-test');
const listRecords = vi.fn();
const deleteRecord = vi.fn();
const createRecord = vi.fn();
const getRecord = vi.fn();
const putRecord = vi.fn();
const uploadBlob = vi.fn();
const createKossoriPost = vi.hoisted(() => vi.fn());
const ensureRecord = vi.hoisted(() => vi.fn());

vi.mock('@atproto/api', () => ({
	Agent: class {
		app = { bsky: { actor: { getProfile: vi.fn(async () => ({ data: {} })) } } };
		com = {
			atproto: {
				repo: { listRecords, deleteRecord, createRecord, getRecord, putRecord, uploadBlob },
			},
		};
	},
}));
vi.mock('$lib/oauth/session.svelte', async () => {
	const { readable } = await import('svelte/store');
	return { session: readable({ did }) };
});
vi.mock('$lib/i18n/languagePreferences.svelte', () => ({ languagePreferences: {} }));
vi.mock('$lib/optin/scope-optin', () => ({ hasOptInScope: vi.fn(async () => false) }));
vi.mock('$lib/standardsite/cache', () => ({ forgetPublicationCache: vi.fn() }));
vi.mock('$lib/standardsite/repo', () => ({ deleteNagiStandardSiteRecords: vi.fn() }));
vi.mock('$lib/api/appview', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/appview')>()),
	createKossoriPost,
	ensureRecord,
}));

import {
	createNagiProfileFromBluesky,
	getOwnNagiProfile,
	putProfile,
	createPost,
	ensureOwnNagiProfile,
	deleteAllNagiRecords,
	NAGI_ACCOUNT_DATA_COLLECTIONS,
	preparePostDraft,
	updatePost,
	attachCrosspost,
	createEmojiComment,
	deleteEmojiComment,
	EMOJI_COMMENT,
	createOmikujiRecord,
	omikujiRecordNeedsPaper,
	syncOmikujiRecordPaper,
} from './records';
import type { OmikujiPaperView } from '$lib/api/types';
import { languagePreferences } from '$lib/i18n/languagePreferences.svelte';

const reply = {
	root: { uri: 'at://did:plc:root/com.suibari.nagi.post/root', cid: 'bafyroot' },
	parent: { uri: 'at://did:plc:parent/com.suibari.nagi.post/parent', cid: 'bafyparent' },
};

describe('silent replies', () => {
	it('adds silentReply only when the draft is a reply', () => {
		const silentReply = preparePostDraft(
			'reply',
			reply,
			undefined,
			[],
			[],
			[],
			[],
			false,
			false,
			true,
		);
		const topLevel = preparePostDraft(
			'top level',
			undefined,
			undefined,
			[],
			[],
			[],
			[],
			false,
			true,
			true,
		);

		expect(silentReply.silentReply).toBe(true);
		expect(topLevel.botSilent).toBe(true);
		expect(topLevel.silentReply).toBeUndefined();
	});

	it('writes silentReply to the public Nagi post record', async () => {
		createRecord.mockResolvedValue({
			data: { uri: 'at://did:plc:self/com.suibari.nagi.post/reply', cid: 'bafyreply' },
		});
		const draft = preparePostDraft('reply', reply, undefined, [], [], [], [], false, false, true);

		await createPost(draft, { images: [], cards: [] });

		expect(createRecord).toHaveBeenCalledWith(
			expect.objectContaining({
				record: expect.objectContaining({ reply, silentReply: true }),
			}),
		);
	});

	it('writes replyGate to the public Nagi post record', async () => {
		createRecord.mockResolvedValue({
			data: { uri: 'at://did:plc:self/com.suibari.nagi.post/gated', cid: 'bafygated' },
		});
		const draft = preparePostDraft('closed', undefined, undefined, [], [], [], [], false, true);
		draft.replyGate = 'nobody';

		await createPost(draft, { images: [], cards: [] });

		expect(createRecord).toHaveBeenCalledWith(
			expect.objectContaining({
				record: expect.objectContaining({ botSilent: true, replyGate: 'nobody' }),
			}),
		);
	});

	it('sends replyGate through the AppView-only kossori route', async () => {
		createKossoriPost.mockResolvedValue({
			uri: 'at://did:web:nagi-api.suibari.com/com.suibari.nagi.post/gated',
			cid: 'bafykossori',
		});
		const draft = preparePostDraft('bot only', undefined, undefined, [], [], [], [], true);
		draft.replyGate = 'bot';

		await createPost(draft);

		expect(createKossoriPost).toHaveBeenCalledWith(expect.objectContaining({ replyGate: 'bot' }));
	});

	it('writes silentReply through the AppView-only kossori reply route', async () => {
		createKossoriPost.mockResolvedValue({
			uri: 'at://did:web:nagi-api.suibari.com/com.suibari.nagi.post/reply',
			cid: 'bafykossori',
		});
		const draft = preparePostDraft('reply', reply, undefined, [], [], [], [], true, false, true);

		await createPost(draft);

		expect(createKossoriPost).toHaveBeenCalledWith(
			expect.objectContaining({ reply, silentReply: true }),
		);
	});
	it('sends botSilent with a kossori silent reply to Bot-tan', async () => {
		createKossoriPost.mockResolvedValue({
			uri: 'at://did:web:nagi-api.suibari.com/com.suibari.nagi.post/reply',
			cid: 'bafykossori',
		});
		const draft = preparePostDraft('reply', reply, undefined, [], [], [], [], true, true, true);

		await createPost(draft);

		expect(createKossoriPost).toHaveBeenCalledWith(
			expect.objectContaining({ reply, botSilent: true, silentReply: true }),
		);
	});

	it('writes botSilent with a public silent reply to Bot-tan', async () => {
		createRecord.mockResolvedValue({
			data: { uri: 'at://did:plc:self/com.suibari.nagi.post/reply', cid: 'bafyreply' },
		});
		const draft = preparePostDraft('reply', reply, undefined, [], [], [], [], false, true, true);

		await createPost(draft, { images: [], cards: [] });

		expect(createRecord).toHaveBeenCalledWith(
			expect.objectContaining({
				record: expect.objectContaining({ reply, botSilent: true, silentReply: true }),
			}),
		);
	});
});

describe('content warning storage boundaries', () => {
	it('keeps self-labels on the post and per-image warnings on each attachment', () => {
		const draft = preparePostDraft(
			'warning boundaries',
			undefined,
			undefined,
			[
				{
					id: 'image-1',
					blob: new Blob(['image'], { type: 'image/png' }),
					previewUrl: 'blob:image-1',
					alt: '',
					contentWarning: true,
					aspectRatio: { width: 1, height: 1 },
				},
			],
			[],
			[],
			[],
			false,
			false,
			false,
			['sexual', 'ai-generated'],
		);

		expect(draft.labels).toEqual({
			$type: 'com.atproto.label.defs#selfLabels',
			values: [{ val: 'sexual' }, { val: 'ai-generated' }],
		});
		expect(draft.attachments[0]).toEqual(expect.objectContaining({ contentWarning: true }));
		expect(draft.attachments[0]).not.toHaveProperty('labels');
	});
});

const videoRecord = {
	video: { $type: 'blob', ref: { $link: 'bafkreivideo' }, mimeType: 'video/mp4', size: 1 },
	alt: 'running cat',
	aspectRatio: { width: 16, height: 9 },
};
const quoteRef = { uri: 'at://did:plc:other/com.suibari.nagi.post/quoted', cid: 'bafyquote' };
const videoDraft = (video = videoRecord, quote?: typeof quoteRef) =>
	preparePostDraft('video', undefined, quote, [], [], [], [], false, false, false, [], video);

describe('video posts', () => {
	beforeEach(() => {
		createRecord.mockReset();
		getRecord.mockReset();
		putRecord.mockReset();
		uploadBlob.mockReset();
		createRecord.mockResolvedValue({
			data: { uri: `at://${did}/com.suibari.nagi.post/video`, cid: 'bafyvideo' },
		});
		putRecord.mockResolvedValue({
			data: { uri: `at://${did}/com.suibari.nagi.post/post`, cid: 'bafyupdated' },
		});
		ensureRecord.mockResolvedValue({});
	});

	it('writes a #video embed without uploading anything again', async () => {
		const draft = videoDraft();
		await createPost(draft, { images: [], cards: [], video: draft.video });

		expect(uploadBlob).not.toHaveBeenCalled();
		expect(createRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#video',
			...videoRecord,
		});
	});

	it('puts the video inside the quote embed when quoting', async () => {
		const draft = videoDraft(videoRecord, quoteRef);
		await createPost(draft, { images: [], cards: [], video: draft.video });

		expect(createRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#quote',
			record: quoteRef,
			video: videoRecord,
		});
	});

	it('marks the post CW-restricted when the video has a content warning', () => {
		expect(
			videoDraft({ ...videoRecord, contentWarning: true } as typeof videoRecord).cwRestricted,
		).toBe(true);
	});

	it('writes images and a video together as a #gallery embed', async () => {
		const draft = videoDraft();
		const image = { image: {}, alt: '', aspectRatio: { width: 1, height: 1 } };
		await createPost(draft, { images: [image], cards: [], video: draft.video });

		expect(createRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#gallery',
			items: [
				{ $type: 'com.suibari.nagi.post#image', ...image },
				{ $type: 'com.suibari.nagi.post#video', ...videoRecord },
			],
		});
	});

	it('keeps images and a video side by side in a quote', async () => {
		const draft = videoDraft(videoRecord, quoteRef);
		const image = { image: {}, alt: '', aspectRatio: { width: 1, height: 1 } };
		await createPost(draft, { images: [image], cards: [], video: draft.video });

		expect(createRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#quote',
			record: quoteRef,
			images: [image],
			video: videoRecord,
		});
	});

	it('keeps the stored blob and only rewrites alt when editing', async () => {
		getRecord.mockResolvedValue({
			data: {
				value: {
					$type: 'com.suibari.nagi.post',
					text: 'old',
					embed: { $type: 'com.suibari.nagi.post#video', ...videoRecord },
				},
			},
		});

		const result = await updatePost('post', preparePostDraft('new'), [], {
			video: { kind: 'keep', alt: '' },
		});

		const embed = putRecord.mock.calls[0][0].record.embed;
		expect(embed).toEqual({
			$type: 'com.suibari.nagi.post#video',
			video: videoRecord.video,
			aspectRatio: videoRecord.aspectRatio,
		});
		expect(result.videoView?.playlist).toBe(
			`https://video.bsky.app/watch/${encodeURIComponent(did)}/bafkreivideo/playlist.m3u8`,
		);
	});

	it('removes the video, and lets images replace it in the same edit', async () => {
		getRecord.mockResolvedValue({
			data: {
				value: {
					$type: 'com.suibari.nagi.post',
					text: 'old',
					embed: { $type: 'com.suibari.nagi.post#video', ...videoRecord },
				},
			},
		});
		uploadBlob.mockResolvedValue({ data: { blob: { ref: { $link: 'bafyimage' } } } });
		const image = {
			kind: 'new' as const,
			id: 'new',
			blob: new Blob(['x'], { type: 'image/png' }),
			previewUrl: 'blob:x',
			alt: '',
			aspectRatio: { width: 1, height: 1 },
		};

		const result = await updatePost('post', preparePostDraft('new'), [image], {
			video: { kind: 'remove' },
		});

		const embed = putRecord.mock.calls[0][0].record.embed;
		expect(embed.$type).toBe('com.suibari.nagi.post#images');
		expect(embed).not.toHaveProperty('video');
		expect(result.videoView).toBeNull();
	});

	it('replaces removed images with a newly attached video', async () => {
		getRecord.mockResolvedValue({
			data: {
				value: {
					$type: 'com.suibari.nagi.post',
					text: 'old',
					embed: {
						$type: 'com.suibari.nagi.post#images',
						images: [{ image: { ref: { $link: 'bafyold' } }, alt: '' }],
					},
				},
			},
		});

		await updatePost('post', preparePostDraft('new'), [], {
			video: { kind: 'new', record: videoRecord },
		});

		expect(putRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#video',
			...videoRecord,
		});
	});

	const storedImage = { image: { ref: { $link: 'bafyold' } }, alt: 'old image' };
	const existingImage = {
		kind: 'existing' as const,
		id: 'old',
		sourceIndex: 0,
		previewUrl: '/api/blob/old',
		alt: 'old image',
	};
	const galleryRecord = {
		$type: 'com.suibari.nagi.post#gallery',
		items: [
			{ $type: 'com.suibari.nagi.post#image', ...storedImage },
			{ $type: 'com.suibari.nagi.post#video', ...videoRecord },
		],
	};
	const storedPost = (embed: unknown) =>
		getRecord.mockResolvedValue({
			data: { value: { $type: 'com.suibari.nagi.post', text: 'old', embed } },
		});

	it('turns an image post into a #gallery when a video is added', async () => {
		storedPost({ $type: 'com.suibari.nagi.post#images', images: [storedImage] });

		await updatePost('post', preparePostDraft('new'), [existingImage], {
			video: { kind: 'new', record: videoRecord },
		});

		expect(putRecord.mock.calls[0][0].record.embed).toEqual(galleryRecord);
	});

	it('falls back to #images when the video is removed from a #gallery', async () => {
		storedPost(galleryRecord);

		await updatePost('post', preparePostDraft('new'), [existingImage], {
			video: { kind: 'remove' },
		});

		expect(putRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#images',
			images: [storedImage],
		});
	});

	it('falls back to #video when the images are removed from a #gallery', async () => {
		storedPost(galleryRecord);

		await updatePost('post', preparePostDraft('new'), [], {
			video: { kind: 'keep', alt: videoRecord.alt },
		});

		expect(putRecord.mock.calls[0][0].record.embed).toEqual({
			$type: 'com.suibari.nagi.post#video',
			...videoRecord,
		});
	});

	it('drops the embed when everything is removed from a #gallery', async () => {
		storedPost(galleryRecord);

		await updatePost('post', preparePostDraft('new'), [], { video: { kind: 'remove' } });

		expect(putRecord.mock.calls[0][0].record).not.toHaveProperty('embed');
	});

	it('keeps the #gallery untouched when only the text is edited', async () => {
		storedPost(galleryRecord);

		await updatePost('post', preparePostDraft('new'));

		expect(putRecord.mock.calls[0][0].record.embed).toEqual(galleryRecord);
	});

	it('refuses to put media into an unknown embed', async () => {
		storedPost({ $type: 'com.example.unknown' });

		await expect(
			updatePost('post', preparePostDraft('new'), [], {
				video: { kind: 'new', record: videoRecord },
			}),
		).rejects.toThrow();
		expect(putRecord).not.toHaveBeenCalled();
	});
});

describe('post link card editing', () => {
	beforeEach(() => {
		getRecord.mockReset();
		putRecord.mockReset();
		uploadBlob.mockReset();
		ensureRecord.mockReset();
		putRecord.mockResolvedValue({
			data: { uri: `at://${did}/com.suibari.nagi.post/post`, cid: 'bafyupdated' },
		});
		ensureRecord.mockResolvedValue({});
	});

	it('replaces the stored cards, reuses an existing thumb, and uploads only a new thumb', async () => {
		const removedThumb = { ref: { $link: 'bafyremoved' } };
		const reusedThumb = { ref: { $link: 'bafyreused' } };
		getRecord.mockResolvedValue({
			data: {
				value: {
					$type: 'com.suibari.nagi.post',
					text: 'old',
					createdAt: '2026-09-13T00:00:00.000Z',
					linkCards: [
						{ uri: 'https://removed.example/', title: 'Removed', thumb: removedThumb },
						{ uri: 'https://kept.example/', title: 'Old title', thumb: reusedThumb },
					],
				},
			},
		});
		const newThumbnail = new Blob(['thumbnail'], { type: 'image/png' });
		uploadBlob.mockResolvedValue({ data: { blob: { ref: { $link: 'bafynew' } } } });
		const draft = preparePostDraft(
			'https://kept.example/ https://new.example/',
			undefined,
			undefined,
			[],
			[
				{
					uri: 'https://kept.example/',
					title: 'Kept',
					description: 'Updated metadata',
					previewUrl: '/api/blob/author/bafyreused',
					sourceIndex: 1,
				},
				{
					uri: 'https://new.example/',
					title: 'New',
					thumbnail: newThumbnail,
				},
			],
		);

		const result = await updatePost('post', draft);

		expect(uploadBlob).toHaveBeenCalledTimes(1);
		expect(uploadBlob).toHaveBeenCalledWith(newThumbnail, { encoding: 'image/png' });
		const record = putRecord.mock.calls[0][0].record;
		expect(record.linkCards).toEqual([
			{
				uri: 'https://kept.example/',
				title: 'Kept',
				description: 'Updated metadata',
				thumb: reusedThumb,
			},
			{
				uri: 'https://new.example/',
				title: 'New',
				thumb: { ref: { $link: 'bafynew' } },
			},
		]);
		expect(record.linkCards).not.toContainEqual(
			expect.objectContaining({ uri: 'https://removed.example/' }),
		);
		expect(result.linkCardViews).toEqual([
			{
				uri: 'https://kept.example/',
				title: 'Kept',
				description: 'Updated metadata',
				thumb: '/api/blob/author/bafyreused',
			},
			{
				uri: 'https://new.example/',
				title: 'New',
				thumb: `/api/blob/${encodeURIComponent(did)}/bafynew`,
			},
		]);
	});

	it('removes the stored linkCards field when every card is deleted', async () => {
		getRecord.mockResolvedValue({
			data: {
				value: {
					$type: 'com.suibari.nagi.post',
					text: 'old',
					linkCards: [{ uri: 'https://old.example/', title: 'Old' }],
				},
			},
		});
		const draft = preparePostDraft('link removed');

		const result = await updatePost('post', draft);

		const record = putRecord.mock.calls[0][0].record;
		expect(record).not.toHaveProperty('linkCards');
		expect(uploadBlob).not.toHaveBeenCalled();
		expect(result.linkCardViews).toEqual([]);
	});

	const documentRecord = (tags?: string[]) => ({
		data: {
			value: {
				$type: 'site.standard.document',
				site: 'at://did:plc:author/site.standard.publication/self',
				path: '/3abc',
				title: '記事',
				publishedAt: '2026-11-16T00:00:00.000Z',
				...(tags ? { tags } : {}),
				nagi: { $type: 'com.suibari.nagi.post', text: '# 記事\n\n本文' },
			},
		},
	});

	it('replaces article tags only when the blog editor passes them', async () => {
		getRecord.mockResolvedValue(documentRecord(['古いタグ']));
		await updatePost('3abc', preparePostDraft('# 記事\n\n本文'), undefined, {
			collection: 'site.standard.document',
		});
		expect(putRecord.mock.calls[0][0].record.tags).toEqual(['古いタグ']);

		await updatePost('3abc', preparePostDraft('# 記事\n\n本文'), undefined, {
			collection: 'site.standard.document',
			tags: ['新しいタグ'],
		});
		expect(putRecord.mock.calls[1][0].record.tags).toEqual(['新しいタグ']);

		await updatePost('3abc', preparePostDraft('# 記事\n\n本文'), undefined, {
			collection: 'site.standard.document',
			tags: [],
		});
		expect(putRecord.mock.calls[2][0].record).not.toHaveProperty('tags');
	});
});

describe('deleteAllNagiRecords', () => {
	beforeEach(() => {
		listRecords.mockReset();
		deleteRecord.mockReset();
		createRecord.mockReset();
		createKossoriPost.mockReset();
		listRecords.mockImplementation(async ({ collection }: { collection: string }) => ({
			data: {
				records:
					collection === 'com.suibari.nagi.bluemoji'
						? []
						: [{ uri: `at://${did}/${collection}/record` }],
			},
		}));
		deleteRecord.mockResolvedValue({});
	});

	it('deletes every Nagi-owned account-data collection from the user PDS', async () => {
		expect(NAGI_ACCOUNT_DATA_COLLECTIONS).toEqual([
			'com.suibari.nagi.post',
			'com.suibari.nagi.reaction',
			'com.suibari.nagi.profile',
			'com.suibari.nagi.channel',
			'com.suibari.nagi.news',
			'com.suibari.nagi.appLinks',
			// ゼンカツの提出とドローの控え。どちらも本人の repo にあるので、
			// アカウントデータの削除で必ず消えること。
			'com.suibari.nagi.zenkatsu',
			'com.suibari.nagi.cardGet',
			// ラジオの公開。消せば引用カードも出なくなる。
			'com.suibari.nagi.radio',
			// 初凪のおみくじの控え。消せば紐からも外れる。
			'com.suibari.nagi.omikuji',
			'com.suibari.nagi.emojiExplanationComment',
		]);

		await deleteAllNagiRecords();

		expect(deleteRecord.mock.calls.map(([call]) => call.collection)).toEqual([
			...NAGI_ACCOUNT_DATA_COLLECTIONS,
		]);
	});
});

describe('initial Nagi profile', () => {
	beforeEach(() => {
		getRecord.mockReset();
		putRecord.mockReset();
		ensureRecord.mockReset();
		ensureRecord.mockResolvedValue({});
	});
	it('copies the Bluesky website on registration and saves later edits only in Nagi', async () => {
		getRecord.mockResolvedValue({
			data: {
				value: {
					displayName: 'Bluesky name',
					description: 'Bio',
					website: 'https://bluesky.example/',
				},
			},
		});
		putRecord.mockResolvedValue({
			data: { uri: `at://${did}/com.suibari.nagi.profile/self`, cid: 'new' },
		});
		await expect(createNagiProfileFromBluesky()).resolves.toBe(true);
		expect(putRecord).toHaveBeenLastCalledWith(
			expect.objectContaining({
				collection: 'com.suibari.nagi.profile',
				swapRecord: null,
				record: expect.objectContaining({ website: 'https://bluesky.example/' }),
			}),
		);
		getRecord.mockResolvedValue({ data: { value: putRecord.mock.calls[0][0].record } });
		const profile = await getOwnNagiProfile();
		expect(profile?.website).toBe('https://bluesky.example/');
		await putProfile('Nagi name', 'Bio', { ...profile!, website: 'nagi.example' });
		expect(putRecord).toHaveBeenLastCalledWith(
			expect.objectContaining({
				collection: 'com.suibari.nagi.profile',
				record: expect.objectContaining({ website: 'https://nagi.example/' }),
			}),
		);
		await putProfile('Nagi name', 'Bio', { ...profile!, website: '' });
		expect(putRecord.mock.calls.at(-1)?.[0].record.website).toBe('');
		expect(
			putRecord.mock.calls.every(([call]) => call.collection === 'com.suibari.nagi.profile'),
		).toBe(true);
	});
	it('reports no new profile when another tab already saved it', async () => {
		getRecord
			.mockRejectedValueOnce({ error: 'RecordNotFound' })
			.mockResolvedValueOnce({ data: { value: { displayName: 'Other tab' } } });
		putRecord.mockRejectedValue({ error: 'InvalidSwap' });
		await expect(createNagiProfileFromBluesky()).resolves.toBe(false);
		expect(ensureRecord).not.toHaveBeenCalled();
	});
	it('propagates an unsuccessful first save when no profile exists', async () => {
		getRecord.mockRejectedValue({ error: 'RecordNotFound' });
		putRecord.mockRejectedValue(new Error('offline'));
		await expect(createNagiProfileFromBluesky()).rejects.toThrow('offline');
		expect(ensureRecord).not.toHaveBeenCalled();
	});
	it('rejects invalid website URLs before writing', async () => {
		await expect(
			putProfile('Name', '', {
				displayName: 'Name',
				description: '',
				website: 'ftp://example.com',
			}),
		).rejects.toThrow('Invalid website URL');
		expect(putRecord).not.toHaveBeenCalled();
	});
	it('creates an empty profile only when absent and requests indexing', async () => {
		getRecord.mockRejectedValue({ error: 'RecordNotFound' });
		putRecord.mockResolvedValue({
			data: { uri: `at://${did}/com.suibari.nagi.profile/self`, cid: 'new' },
		});
		const profile = await ensureOwnNagiProfile();
		expect(putRecord).toHaveBeenCalledWith(
			expect.objectContaining({
				repo: did,
				collection: 'com.suibari.nagi.profile',
				rkey: 'self',
				swapRecord: null,
				record: { $type: 'com.suibari.nagi.profile', ...profile },
			}),
		);
		expect(profile.displayName).toBe('');
		expect(profile.description).toBe('');
		expect(Number.isNaN(Date.parse(profile.createdAt!))).toBe(false);
		expect(ensureRecord).toHaveBeenCalled();
	});
	it('keeps existing profiles without writing', async () => {
		getRecord.mockResolvedValue({
			data: { value: { displayName: 'Existing', createdAt: '2026-01-01T00:00:00Z' } },
		});
		expect((await ensureOwnNagiProfile()).displayName).toBe('Existing');
		expect(putRecord).not.toHaveBeenCalled();
	});
	it('preserves a profile saved concurrently', async () => {
		getRecord
			.mockRejectedValueOnce({ error: 'RecordNotFound' })
			.mockResolvedValueOnce({ data: { value: { displayName: 'Other tab' } } });
		putRecord.mockRejectedValue({ error: 'InvalidSwap' });
		expect((await ensureOwnNagiProfile()).displayName).toBe('Other tab');
	});
	it('does not create a profile when the initial read fails', async () => {
		getRecord.mockRejectedValue(new Error('offline'));
		await expect(ensureOwnNagiProfile()).rejects.toThrow('offline');
		expect(putRecord).not.toHaveBeenCalled();
	});
});

describe('link card limit', () => {
	const cards = Array.from({ length: 6 }, (_, index) => ({
		uri: `https://example.com/${index}`,
		title: `リンク${index}`,
	}));

	it('keeps four cards on plain posts and every card on articles', () => {
		expect(preparePostDraft('本文', undefined, undefined, [], cards).linkCards).toHaveLength(4);
		expect(
			preparePostDraft(
				'本文',
				undefined,
				undefined,
				[],
				cards,
				[],
				[],
				false,
				false,
				false,
				[],
				undefined,
				{
					article: true,
				},
			).linkCards,
		).toHaveLength(6);
	});
});

describe('attachCrosspost', () => {
	const uri = `at://${did}/com.suibari.nagi.post/3mpost`;
	const ref = {
		root: { uri: `at://${did}/app.bsky.feed.post/a`, cid: 'bafya' },
		tail: { uri: `at://${did}/app.bsky.feed.post/b`, cid: 'bafyb' },
		threadRoot: { uri: `at://${did}/app.bsky.feed.post/a`, cid: 'bafya' },
	};
	const stored = {
		$type: 'com.suibari.nagi.post',
		text: 'hello',
		createdAt: '2026-11-12T00:00:00Z',
	};
	const swapError = Object.assign(new Error('Record was at bafyedited'), { error: 'InvalidSwap' });

	beforeEach(() => {
		getRecord.mockReset();
		putRecord.mockReset();
		ensureRecord.mockReset();
		ensureRecord.mockResolvedValue(undefined);
	});

	it('adds only the crosspost reference to the stored record, guarded by its cid', async () => {
		getRecord.mockResolvedValue({ data: { value: stored, cid: 'bafycreated' } });
		putRecord.mockResolvedValue({ data: { uri, cid: 'bafylinked' } });

		await attachCrosspost(uri, ref);

		expect(putRecord).toHaveBeenCalledTimes(1);
		expect(putRecord.mock.calls[0][0]).toMatchObject({
			repo: did,
			collection: 'com.suibari.nagi.post',
			rkey: '3mpost',
			swapRecord: 'bafycreated',
			record: { ...stored, crosspost: ref },
		});
		expect(ensureRecord).toHaveBeenCalledWith(uri, 'bafylinked');
	});

	it('re-reads and retries once when the post was edited in between', async () => {
		const edited = { ...stored, text: 'edited' };
		getRecord
			.mockResolvedValueOnce({ data: { value: stored, cid: 'bafycreated' } })
			.mockResolvedValueOnce({ data: { value: edited, cid: 'bafyedited' } });
		putRecord
			.mockRejectedValueOnce(swapError)
			.mockResolvedValueOnce({ data: { uri, cid: 'bafylinked' } });

		await attachCrosspost(uri, ref);

		expect(putRecord).toHaveBeenCalledTimes(2);
		expect(putRecord.mock.calls[1][0]).toMatchObject({
			swapRecord: 'bafyedited',
			record: { ...edited, crosspost: ref },
		});
	});

	it('gives up after the second conflict and does not retry other errors', async () => {
		getRecord.mockResolvedValue({ data: { value: stored, cid: 'bafycreated' } });
		putRecord.mockRejectedValue(swapError);
		await expect(attachCrosspost(uri, ref)).rejects.toBe(swapError);
		expect(putRecord).toHaveBeenCalledTimes(2);

		putRecord.mockReset();
		const network = new Error('network');
		putRecord.mockRejectedValue(network);
		await expect(attachCrosspost(uri, ref)).rejects.toBe(network);
		expect(putRecord).toHaveBeenCalledTimes(1);
	});
});

describe('emoji guide comments (EMOJI-20・API-43)', () => {
	const emoji = 'at://did:plc:maker/blue.moji.collection.item/neko';
	beforeEach(() => {
		createRecord.mockReset();
		deleteRecord.mockReset();
		getRecord.mockReset();
		ensureRecord.mockReset();
		ensureRecord.mockResolvedValue({});
		(languagePreferences as { postLanguage?: string }).postLanguage = 'ja';
	});

	it('writes a plain comment with the posting language and asks the AppView to index it', async () => {
		const uri = `at://${did}/${EMOJI_COMMENT}/3mcomment`;
		createRecord.mockResolvedValue({ data: { uri, cid: 'bafycomment' } });
		ensureRecord.mockRejectedValue(new Error('offline'));

		const result = await createEmojiComment(emoji, '  かわいい https://example.com \n');

		expect(result.data.uri).toBe(uri);
		const call = createRecord.mock.calls[0][0];
		expect(call).toMatchObject({ repo: did, collection: EMOJI_COMMENT });
		expect(call.record).toEqual({
			$type: EMOJI_COMMENT,
			subject: emoji,
			text: 'かわいい https://example.com',
			langs: ['ja'],
			createdAt: expect.any(String),
		});
		// facet は付けない（URL もリンクにしない）。
		expect(call.record).not.toHaveProperty('facets');
		expect(ensureRecord).toHaveBeenCalledWith(uri, 'bafycomment');
	});

	it('deletes only the viewer own comment', async () => {
		deleteRecord.mockResolvedValue({});
		await deleteEmojiComment(`at://${did}/${EMOJI_COMMENT}/3mmine`, 'bafymine');
		expect(deleteRecord).toHaveBeenCalledWith({
			repo: did,
			collection: EMOJI_COMMENT,
			rkey: '3mmine',
		});
		expect(ensureRecord).toHaveBeenCalledWith(`at://${did}/${EMOJI_COMMENT}/3mmine`, 'bafymine');

		await expect(
			deleteEmojiComment(`at://did:plc:someone/${EMOJI_COMMENT}/3mother`),
		).rejects.toThrow();
		expect(deleteRecord).toHaveBeenCalledTimes(1);
	});

	it('removes comments in the full data deletion', () => {
		expect(NAGI_ACCOUNT_DATA_COLLECTIONS).toContain(EMOJI_COMMENT);
	});
});

describe('omikuji paper in the record', () => {
	const items = [
		{
			key: 'love',
			labelJa: '恋愛',
			labelEn: 'Love',
			commentJa: '合成の一言',
			commentEn: 'Synthetic',
		},
		{ key: 'work', labelJa: '仕事', labelEn: 'Work' },
	];
	const writing: OmikujiPaperView = {
		year: 2027,
		title: '合成大吉',
		items: items.map(({ key, labelJa, labelEn }) => ({ key, labelJa, labelEn })),
		commentStatus: 'writing',
	};
	const ready: OmikujiPaperView = {
		...writing,
		items,
		commentJa: '合成の締め',
		commentEn: 'Synthetic closing',
		commentStatus: 'ready',
	};
	const uri = `at://${did}/com.suibari.nagi.omikuji/2027`;
	const stored = (value: Record<string, unknown>) =>
		getRecord.mockResolvedValue({ data: { uri, cid: 'bafyold', value } });

	beforeEach(() => {
		getRecord.mockReset();
		putRecord.mockReset();
		ensureRecord.mockReset();
		ensureRecord.mockResolvedValue({});
		putRecord.mockResolvedValue({ data: { uri, cid: 'bafynew' } });
	});

	it('writes the title, items and the comments with the tie', async () => {
		await createOmikujiRecord(2027, 3, ready);
		const call = putRecord.mock.calls[0][0];
		expect(call).toMatchObject({
			collection: 'com.suibari.nagi.omikuji',
			rkey: '2027',
			validate: false,
		});
		expect(call.record).toEqual({
			$type: 'com.suibari.nagi.omikuji',
			year: 2027,
			slot: 3,
			createdAt: expect.any(String),
			title: '合成大吉',
			items,
			commentJa: '合成の締め',
			commentEn: 'Synthetic closing',
		});
		expect(call.record).not.toHaveProperty('commentStatus');
		expect(ensureRecord).toHaveBeenCalledWith(uri, 'bafynew', expect.anything());
	});

	it('writes only the title and items while the comments are still being written', async () => {
		await createOmikujiRecord(2027, 3, writing);
		const record = putRecord.mock.calls[0][0].record;
		expect(record.title).toBe('合成大吉');
		expect(record.items).toEqual(writing.items);
		expect(record).not.toHaveProperty('commentJa');
		expect(record).not.toHaveProperty('commentEn');
	});

	it('compares only the paper fields', () => {
		const base = { year: 2027, slot: 3, createdAt: '2027-01-01T00:00:00.000Z' };
		expect(omikujiRecordNeedsPaper(base, writing)).toBe(true);
		expect(
			omikujiRecordNeedsPaper({ ...base, title: '合成大吉', items: writing.items }, writing),
		).toBe(false);
		expect(
			omikujiRecordNeedsPaper({ ...base, title: '合成大吉', items: writing.items }, ready),
		).toBe(true);
		expect(
			omikujiRecordNeedsPaper({ ...base, title: '書き換えた', items: writing.items }, writing),
		).toBe(true);
		expect(
			omikujiRecordNeedsPaper(
				{
					...base,
					title: '合成大吉',
					items: [...items].reverse(),
					commentJa: '合成の締め',
					commentEn: 'Synthetic closing',
				},
				ready,
			),
		).toBe(true);
	});

	it('does not write when the record already has the same paper', async () => {
		stored({
			$type: 'com.suibari.nagi.omikuji',
			year: 2027,
			slot: 3,
			createdAt: '2027-01-01T00:00:00.000Z',
			title: '合成大吉',
			items,
			commentJa: '合成の締め',
			commentEn: 'Synthetic closing',
		});
		await expect(syncOmikujiRecordPaper(ready)).resolves.toBe('unchanged');
		expect(putRecord).not.toHaveBeenCalled();
		expect(ensureRecord).not.toHaveBeenCalled();
	});

	it('adds the comments that arrived later and keeps year, slot and createdAt', async () => {
		stored({
			$type: 'com.suibari.nagi.omikuji',
			year: 2027,
			slot: 3,
			createdAt: '2027-01-01T00:00:00.000Z',
			title: '合成大吉',
			items: writing.items,
		});
		await expect(syncOmikujiRecordPaper(ready)).resolves.toBe('written');
		const call = putRecord.mock.calls[0][0];
		expect(call).toMatchObject({ rkey: '2027', swapRecord: 'bafyold', validate: false });
		expect(call.record).toEqual({
			$type: 'com.suibari.nagi.omikuji',
			year: 2027,
			slot: 3,
			createdAt: '2027-01-01T00:00:00.000Z',
			title: '合成大吉',
			items,
			commentJa: '合成の締め',
			commentEn: 'Synthetic closing',
		});
		expect(ensureRecord).toHaveBeenCalledWith(uri, 'bafynew', expect.anything());
	});

	it('adds the paper to a record written before the paper was stored', async () => {
		stored({
			$type: 'com.suibari.nagi.omikuji',
			year: 2027,
			slot: 5,
			createdAt: '2027-01-02T03:04:05.000Z',
		});
		await syncOmikujiRecordPaper(writing);
		expect(putRecord.mock.calls[0][0].record).toEqual({
			$type: 'com.suibari.nagi.omikuji',
			year: 2027,
			slot: 5,
			createdAt: '2027-01-02T03:04:05.000Z',
			title: '合成大吉',
			items: writing.items,
		});
	});

	it('replaces an edited paper with the AppView paper and drops stale comments', async () => {
		stored({
			year: 2027,
			slot: 3,
			createdAt: '2027-01-01T00:00:00.000Z',
			title: '書き換えた',
			items: [],
			commentJa: '書き足した',
		});
		await syncOmikujiRecordPaper(writing);
		const record = putRecord.mock.calls[0][0].record;
		expect(record.title).toBe('合成大吉');
		expect(record).not.toHaveProperty('commentJa');
	});

	it('does not write the record back after the owner deleted it', async () => {
		getRecord.mockRejectedValue(
			Object.assign(new Error('Could not locate record'), { error: 'RecordNotFound' }),
		);
		await expect(syncOmikujiRecordPaper(ready)).resolves.toBe('missing');
		expect(putRecord).not.toHaveBeenCalled();
	});
});
