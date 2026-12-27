import { get } from 'svelte/store';
import { Agent } from '@atproto/api';
import { session } from '$lib/oauth/session.svelte';
import { parsePostText, type EmojiSelection, type MentionSelection } from './facets';
import { languagePreferences } from '$lib/i18n/languagePreferences.svelte';
import type { ImageAttachment, PostEditImage } from '$lib/images';
import type {
	EmojiView,
	LinkCardView,
	NewsSubmissionPreview,
	OmikujiItemView,
	OmikujiPaperView,
	PostImage,
	PostVideoView,
	StrongRef,
} from '$lib/api/types';
import { blueskyVideoUrls } from '$lib/video';
import { BLUEMOJI_ITEM, bluemojiRefOf, NAGI_BLUEMOJI } from './bluemoji';
import { hasOptInScope } from '$lib/optin/scope-optin';
import { forgetPublicationCache } from '$lib/standardsite/cache';
import { deleteNagiStandardSiteRecords } from '$lib/standardsite/repo';
import { hasContentWarning } from './contentWarning';
import { PostSubmissionError } from '$lib/post/submission-error';
import { createKossoriPost, deleteKossoriPost, ensureRecord } from '$lib/api/appview';
import { isAppviewOwnedUri } from '$lib/post/appview-uri';
import { buildRecord as buildArticleRecord, usableAsCoverImage } from '$lib/standardsite/record';
import { DOCUMENT } from '$lib/standardsite/types';
import { extractTitle } from './markdown';
import { buildPostEmbed, postEmbedMedia, type StoredPostImage } from './post-embed';
const POST = 'com.suibari.nagi.post',
	REACTION = 'com.suibari.nagi.reaction',
	PROFILE = 'com.suibari.nagi.profile',
	// チャンネルは廃止したが、全データ削除で過去に作ったレコードを消せるよう一覧に残す。
	CHANNEL = 'com.suibari.nagi.channel';
const NEWS = 'com.suibari.nagi.news';
const ZENKATSU = 'com.suibari.nagi.zenkatsu';
const CARD_GET = 'com.suibari.nagi.cardGet';
const RADIO = 'com.suibari.nagi.radio';
const OMIKUJI = 'com.suibari.nagi.omikuji';
export const EMOJI_COMMENT = 'com.suibari.nagi.emojiExplanationComment';
// 読まなくなったが、全データ削除で消せるよう一覧に残す（PROFILE-13）。
const APP_LINKS = 'com.suibari.nagi.appLinks';
export const NAGI_ACCOUNT_DATA_COLLECTIONS = [
	POST,
	REACTION,
	PROFILE,
	CHANNEL,
	NEWS,
	APP_LINKS,
	ZENKATSU,
	CARD_GET,
	RADIO,
	OMIKUJI,
	EMOJI_COMMENT,
] as const;
const current = () => {
	const value = get(session);
	if (!value) throw new Error('Authentication required');
	return value;
};

/**
 * 書き込み直後に AppView へ「PDS の現在状態を取りに来い」と伝える。
 *
 * 取り込みは本来 firehose 経由だが、上流が止まっている間は次の reconcile まで反映されない。
 * 自分の操作だけはこの経路で確実に通す。失敗しても firehose と reconcile が拾うので握り潰す。
 */
async function indexed<T extends { data: { uri: string; cid: string } }>(
	write: Promise<T>,
): Promise<T> {
	const response = await write;
	await ensureRecord(response.data.uri, response.data.cid).catch(() => undefined);
	return response;
}

/**
 * レコードを消し、消えた事実を AppView へ伝える。
 *
 * ensureRecord は lexicon 上 cid が必須だが、削除後の PDS からは取れない。呼び出し側が
 * 持っていなければ消す前に読んでおく（AppView は URI で引くので、値は削除直前のもので足りる）。
 * cid が取れなくても削除自体は続行し、その場合の反映は reconcile に委ねる。
 */
async function deleteAndIndex(collection: string, rkey: string, cid?: string) {
	const s = current();
	const agent = new Agent(s);
	const known =
		cid ??
		(await agent.com.atproto.repo
			.getRecord({ repo: s.did, collection, rkey })
			.then((r) => r.data.cid)
			.catch(() => undefined));
	const response = await agent.com.atproto.repo.deleteRecord({ repo: s.did, collection, rkey });
	if (known)
		await ensureRecord(`at://${s.did}/${collection}/${rkey}`, known).catch(() => undefined);
	return response;
}

export type ProfileDraft = {
	displayName: string;
	description: string;
	website?: string;
	avatar?: unknown;
	avatarUrl?: string;
	createdAt?: string;
};

export function normalizeProfileWebsite(value: string): string | undefined {
	const trimmed = value.trim();
	if (new TextEncoder().encode(trimmed).length > 2048) return undefined;
	if (!trimmed) return '';
	const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
	try {
		const url = new URL(candidate);
		return (url.protocol === 'http:' || url.protocol === 'https:') &&
			new TextEncoder().encode(url.href).length <= 2048
			? url.href
			: undefined;
	} catch {
		return undefined;
	}
}

export type LinkCardDraft = {
	id?: string;
	uri: string;
	title: string;
	description?: string;
	thumbnail?: Blob;
	previewUrl?: string;
	/** 投稿編集時に、元レコードのサムネイル BlobRef を再利用するための位置。 */
	sourceIndex?: number;
};
/** 投稿レコードの crosspost に入れる、Bluesky に同時投稿したコピーへの参照。 */
export type CrosspostRecordRef = { root: StrongRef; tail: StrongRef; threadRoot?: StrongRef };
export type PostDraft = {
	text: string;
	facets: ReturnType<typeof parsePostText>['facets'];
	langs: string[];
	createdAt: string;
	reply?: { root: { uri: string; cid: string }; parent: { uri: string; cid: string } };
	quote?: { uri: string; cid: string };
	attachments: ImageAttachment[];
	/** video.bsky.app で変換済みの動画。画像と併用できる（引用なしなら #gallery で書く）。 */
	video?: PostVideoRecord;
	linkCards: LinkCardDraft[];
	/** こっそりモード。共有フィードには表示せず、本人のプロフィールや検索で確認できる。 */
	kossori?: boolean;
	/**
	 * 作成時からCW運用の投稿。CW（本文の伏せ字・画像のぼかし）は Nagi 独自で、外では効く保証が無い。
	 * そのためブログ（standard.site）・検索向けの公開はしない。CW は後から付け外しできない。
	 * Bluesky へのクロスポストは、Bluesky でも伏せられるかで別に判定する
	 * （crosspost/content-warning.ts）。
	 */
	cwRestricted?: boolean;
	/** botたんサイレント機能。true の投稿には botたんが返信しない。 */
	botSilent?: boolean;
	/** サイレントリプライ。true の返信は直接の返信先へ通知しない。 */
	silentReply?: boolean;
	/** 返信できる人（POST-10）。誰でも返信できるときは付けない。 */
	replyGate?: 'bot' | 'nobody';
	/** セルフラベル (com.atproto.label.defs#selfLabels) */
	labels?: { $type: string; values: Array<{ val: string }> };
	/**
	 * ブログとして書いた投稿。タイトル（本文先頭の見出し）とヘッダー画像
	 * （1枚目の添付）を持つ記事として描画してよい、という印。
	 * 内容そのものは本文と添付に入っているので、レコードにはこの真偽値だけ載せる。
	 */
	article?: boolean;
};

/** com.suibari.nagi.post#video の中身（$type を除く）。 */
export type PostVideoRecord = {
	video: unknown;
	alt?: string;
	contentWarning?: boolean;
	aspectRatio?: { width: number; height: number };
};

/** 通常投稿に付けられるリンクカードの上限。記事は本文の行ごとに置けるので上限を掛けない。 */
export const MAX_POST_LINK_CARDS = 4;

export function preparePostDraft(
	text: string,
	reply?: PostDraft['reply'],
	quote?: PostDraft['quote'],
	attachments: ImageAttachment[] = [],
	linkCards: LinkCardDraft[] = [],
	mentions: MentionSelection[] = [],
	emojis: EmojiSelection[] = [],
	kossori = false,
	botSilent = false,
	silentReply = false,
	selfLabels: string[] = [],
	video?: PostVideoRecord,
	options: { article?: boolean } = {},
): PostDraft {
	const leadingWhitespace = text.length - text.trimStart().length;
	const source = text.trim();
	const parsed = parsePostText(
		source,
		mentions.map((mention) => ({
			...mention,
			start: mention.start - leadingWhitespace,
			end: mention.end - leadingWhitespace,
		})),
		emojis.map((selection) => ({
			...selection,
			start: selection.start - leadingWhitespace,
			end: selection.end - leadingWhitespace,
		})),
	);
	return {
		text: parsed.text,
		facets: parsed.facets,
		langs: [languagePreferences.postLanguage],
		createdAt: new Date().toISOString(),
		reply,
		quote,
		attachments: [...attachments],
		...(video ? { video } : {}),
		linkCards: (options.article ? linkCards : linkCards.slice(0, MAX_POST_LINK_CARDS)).map(
			(card) => ({ ...card }),
		),
		...(hasContentWarning(parsed.text) ||
		attachments.some((image) => image.contentWarning) ||
		video?.contentWarning
			? { cwRestricted: true }
			: {}),
		...(kossori ? { kossori: true } : {}),
		...(botSilent ? { botSilent: true } : {}),
		...(reply && silentReply ? { silentReply: true } : {}),
		...(selfLabels.length > 0
			? {
					labels: {
						$type: 'com.atproto.label.defs#selfLabels',
						values: selfLabels.map((val) => ({ val })),
					},
				}
			: {}),
	};
}

const isRecordNotFound = (error: unknown) =>
	typeof error === 'object' &&
	error !== null &&
	(('error' in error && (error as { error?: unknown }).error === 'RecordNotFound') ||
		('message' in error &&
			typeof (error as { message?: unknown }).message === 'string' &&
			(error as { message: string }).message.includes('RecordNotFound')));

export async function getOwnNagiProfile(s = current()): Promise<ProfileDraft | null> {
	try {
		const response = await new Agent(s).com.atproto.repo.getRecord({
			repo: s.did,
			collection: PROFILE,
			rkey: 'self',
		});
		const value = response.data.value as Partial<ProfileDraft>;
		return {
			displayName: typeof value.displayName === 'string' ? value.displayName : '',
			description: typeof value.description === 'string' ? value.description : '',
			website: typeof value.website === 'string' ? value.website : '',
			avatar: value.avatar,
			createdAt: typeof value.createdAt === 'string' ? value.createdAt : undefined,
		};
	} catch (error) {
		if (isRecordNotFound(error)) return null;
		throw error;
	}
}

/** Create the initial profile without overwriting another tab's saved profile. */
export async function ensureOwnNagiProfile(): Promise<ProfileDraft> {
	const existing = await getOwnNagiProfile();
	if (existing) return existing;
	const s = current();
	const profile = { displayName: '', description: '', createdAt: new Date().toISOString() };
	try {
		await indexed(
			new Agent(s).com.atproto.repo.putRecord({
				repo: s.did,
				collection: PROFILE,
				rkey: 'self',
				swapRecord: null,
				validate: false,
				record: { $type: PROFILE, ...profile },
			}),
		);
		return profile;
	} catch (error) {
		// A concurrent tab may have created it after our read.
		const concurrent = await getOwnNagiProfile();
		if (concurrent) return concurrent;
		throw error;
	}
}

/**
 * 初回サインインで Nagi プロフィールを Bluesky のプロフィールから作る。登録画面は挟まない
 * （まず使ってもらい、変えたくなったら設定から変えてもらう）。アバターは同じ repo の blob なので
 * そのまま参照できる。別タブが先に作っていたら上書きせず、作らなかったことを返す。
 */
export async function createNagiProfileFromBluesky(s = current()): Promise<boolean> {
	const draft = await getBlueskyProfileDraft(s);
	try {
		await indexed(
			new Agent(s).com.atproto.repo.putRecord({
				repo: s.did,
				collection: PROFILE,
				rkey: 'self',
				swapRecord: null,
				validate: false,
				record: {
					$type: PROFILE,
					displayName: draft.displayName,
					description: draft.description,
					website: draft.website ?? '',
					...(draft.avatar !== undefined ? { avatar: draft.avatar } : {}),
					createdAt: new Date().toISOString(),
				},
			}),
		);
		return true;
	} catch (error) {
		if (await getOwnNagiProfile(s)) return false;
		throw error;
	}
}

export async function getBlueskyProfileDraft(s = current()): Promise<ProfileDraft> {
	const agent = new Agent(s);
	const [recordResult, viewResult] = await Promise.allSettled([
		agent.com.atproto.repo.getRecord({
			repo: s.did,
			collection: 'app.bsky.actor.profile',
			rkey: 'self',
		}),
		agent.app.bsky.actor.getProfile({ actor: s.did }),
	]);
	const record =
		recordResult.status === 'fulfilled'
			? (recordResult.value.data.value as Partial<ProfileDraft>)
			: undefined;
	const view = viewResult.status === 'fulfilled' ? viewResult.value.data : undefined;
	return {
		displayName:
			typeof record?.displayName === 'string'
				? record.displayName
				: (view?.displayName ?? view?.handle ?? ''),
		description:
			typeof record?.description === 'string' ? record.description : (view?.description ?? ''),
		website:
			typeof record?.website === 'string' ? (normalizeProfileWebsite(record.website) ?? '') : '',
		avatar: record?.avatar,
		avatarUrl: view?.avatar,
	};
}

export async function uploadAvatar(blob: Blob) {
	const s = current();
	const response = await new Agent(s).com.atproto.repo.uploadBlob(blob, { encoding: blob.type });
	return response.data.blob;
}
/**
 * 投稿に添付する blob をアップロードした結果。Bluesky クロスポストでも
 * 同じ blobRef を使い回すため、レコード作成とは分けて公開している。
 */
export type PostAssets = {
	images: {
		image: unknown;
		alt: string;
		contentWarning?: boolean;
		aspectRatio: { width: number; height: number };
	}[];
	cards: { uri: string; title: string; description?: string; thumb?: unknown }[];
	/** 動画は添付した時点で送ってあるので、ここでは draft の値をそのまま運ぶ。 */
	video?: PostVideoRecord;
};

export async function uploadPostAssets(draft: PostDraft): Promise<PostAssets> {
	const s = current();
	const agent = new Agent(s);
	const images = await Promise.all(
		draft.attachments.map(async (attachment) => {
			try {
				const response = await agent.com.atproto.repo.uploadBlob(attachment.blob, {
					encoding: attachment.blob.type,
				});
				return {
					image: response.data.blob,
					alt: attachment.alt,
					...(attachment.contentWarning ? { contentWarning: true } : {}),
					aspectRatio: attachment.aspectRatio,
				};
			} catch (cause) {
				throw new PostSubmissionError('image-upload', cause);
			}
		}),
	);
	const cards = await Promise.all(
		draft.linkCards.map(async (card) => {
			try {
				const thumb = card.thumbnail
					? (
							await agent.com.atproto.repo.uploadBlob(card.thumbnail, {
								encoding: card.thumbnail.type,
							})
						).data.blob
					: undefined;
				return {
					uri: card.uri,
					title: card.title,
					...(card.description ? { description: card.description } : {}),
					...(thumb ? { thumb } : {}),
				};
			} catch (cause) {
				throw new PostSubmissionError('link-card-upload', cause);
			}
		}),
	);
	return { images, cards, ...(draft.video ? { video: draft.video } : {}) };
}

/**
 * 投稿を作る。返り値は経路によらず `{ uri, cid }` に揃える。こっそりは PDS レコードでは
 * ないので createRecord のレスポンス形（`.data`）を通せないため。
 */
export async function createPost(
	draft: PostDraft,
	assets?: PostAssets,
): Promise<{ uri: string; cid: string }> {
	const s = current();
	const agent = new Agent(s);
	// こっそりは PDS に置かない。本文は AppView だけが持ち、URI も著者 DID を含まない
	// AppView 発行のものになる。画像とリンクカードは扱わない（blob は参照レコードのある
	// PDS でしか保持されず、こっそりにはその参照レコードが無いため）。
	if (draft.kossori) {
		try {
			return await createKossoriPost({
				text: draft.text,
				facets: draft.facets,
				langs: draft.langs,
				createdAt: draft.createdAt,
				...(draft.botSilent && { botSilent: true }),
				...(draft.silentReply && { silentReply: true }),
				...(draft.replyGate && { replyGate: draft.replyGate }),
				...(draft.reply && { reply: draft.reply }),
			});
		} catch (cause) {
			throw new PostSubmissionError('record-create', cause);
		}
	}
	const { images, cards, video } = assets ?? (await uploadPostAssets(draft));
	const embed = buildPostEmbed({ images, video, quote: draft.quote });
	try {
		const { data } = await agent.com.atproto.repo.createRecord({
			repo: s.did,
			collection: POST,
			validate: false,
			record: {
				$type: POST,
				text: draft.text,
				facets: draft.facets,
				langs: draft.langs,
				createdAt: draft.createdAt,
				...(draft.cwRestricted && { cwRestricted: true }),
				// kossori はここへ来ない（上で AppView 経路へ分岐済み）。
				...(draft.botSilent && { botSilent: true }),
				...(draft.silentReply && { silentReply: true }),
				...(draft.replyGate && { replyGate: draft.replyGate }),
				...(draft.reply && { reply: draft.reply }),
				// ニュース記事そのものは引用カードで描画し、本文中の別URLだけがここへ入る。
				...(cards.length && { linkCards: cards }),
				...(embed && { embed }),
				...(draft.labels && { labels: draft.labels }),
				...(draft.article && { article: true }),
			},
		});
		return { uri: data.uri, cid: data.cid };
	} catch (cause) {
		throw new PostSubmissionError('record-create', cause);
	}
}
/**
 * 作成済みの投稿へ Bluesky コピーの参照を足す。読んだ版を swapRecord で指定し、
 * その間に本人が編集していたら読み直して1回だけやり直す。見える内容は変えないので、
 * AppView はこの更新を編集とみなさない。
 */
export async function attachCrosspost(uri: string, crosspost: CrosspostRecordRef): Promise<void> {
	const s = current();
	const agent = new Agent(s);
	const rkey = uri.slice(uri.lastIndexOf('/') + 1);
	for (let attempt = 0; ; attempt++) {
		const { data } = await agent.com.atproto.repo.getRecord({
			repo: s.did,
			collection: POST,
			rkey,
		});
		try {
			await indexed(
				agent.com.atproto.repo.putRecord({
					repo: s.did,
					collection: POST,
					rkey,
					validate: false,
					record: { ...(data.value as Record<string, unknown>), crosspost },
					swapRecord: data.cid ?? null,
				}),
			);
			return;
		} catch (error) {
			const conflict = (error as { error?: string })?.error === 'InvalidSwap';
			if (!conflict || attempt >= 1) throw error;
		}
	}
}

/**
 * 投稿を削除する。こっそりは PDS に正本が無いので AppView の手続きを通す。
 * 通常の投稿は従来どおり PDS のレコードを消して AppView へ伝える。
 *
 * こっそり⇄公開の後からの切り替えは無い。保管場所が PDS と AppView で分かれており、
 * 移し替えると URI が変わってリアクションやブックマークが外れるため、投稿時に確定させる。
 */
export async function deletePost(uri: string, cid?: string) {
	if (isAppviewOwnedUri(uri)) return deleteKossoriPost(uri);
	const match = /^at:\/\/[^/]+\/(com\.suibari\.nagi\.post|site\.standard\.document)\/([^/]+)$/.exec(
		uri,
	);
	if (!match) throw new Error('Invalid post URI');
	return deleteRecord(match[1], match[2], cid);
}

type StoredPostLinkCard = {
	uri: string;
	title: string;
	description?: string;
	thumb?: unknown;
};

/**
 * 編集で動画をどうするか。keep は既存の blob のまま alt と CW だけ書き直す。
 * new は添付し直した動画（video.bsky.app で変換済み）。
 */
export type PostVideoEdit =
	| { kind: 'keep'; alt: string; contentWarning?: boolean }
	| { kind: 'new'; record: PostVideoRecord; contentWarning?: boolean }
	| { kind: 'remove' };

/** BlobRef（JSON の $link でも CID オブジェクトでも）から CID 文字列を取り出す。 */
export function blobRefCid(blob: unknown): string | undefined {
	if (!blob || typeof blob !== 'object') return undefined;
	const ref = (blob as { ref?: unknown }).ref;
	if (typeof ref === 'object' && ref !== null && '$link' in ref) {
		const link = (ref as { $link?: unknown }).$link;
		if (typeof link === 'string') return link;
	}
	if (ref && typeof (ref as { toString?: unknown }).toString === 'function') {
		const cid = (ref as { toString: () => string }).toString();
		if (cid && cid !== '[object Object]') return cid;
	}
	return undefined;
}

/**
 * 既存投稿の本文・画像・リンクカードを編集する。既存の画像とカードサムネイルは
 * getRecord した BlobRef を再利用し、新規 Blob だけアップロードする。
 * createdAt・reply・kossori・旧チャンネルの所属等のフィールドは保持する。
 */
export async function updatePost(
	rkey: string,
	draft: PostDraft,
	images?: PostEditImage[],
	/** tags は記事（DOCUMENT）だけ。指定すると document.tags を置き換え、省略すると残す（BLOG-03）。 */
	opts: { collection?: string; video?: PostVideoEdit; tags?: string[] } = {},
) {
	const s = current();
	const agent = new Agent(s);
	const collection = opts.collection === DOCUMENT ? DOCUMENT : POST;
	const { data } = await agent.com.atproto.repo.getRecord({
		repo: s.did,
		collection,
		rkey,
	});
	const original = data.value as Record<string, unknown>;
	const record: Record<string, unknown> = {
		...(collection === DOCUMENT ? ((original.nagi as Record<string, unknown>) ?? {}) : original),
		$type: POST,
		text: draft.text,
		facets: draft.facets,
		langs: draft.langs,
	};
	const cwRestricted = record.cwRestricted === true;
	if (
		!cwRestricted &&
		(hasContentWarning(draft.text) ||
			images?.some((image) => image.contentWarning) ||
			(opts.video && opts.video.kind !== 'remove' && opts.video.contentWarning))
	) {
		throw new Error('Content warnings can only be edited on posts that started with a warning');
	}
	if (cwRestricted) record.cwRestricted = true;
	// 画像・動画は既存 embed を均した値に編集を当て、最後に embed を1回だけ組み立て直す。
	// 型の遷移（#images ⇄ #gallery ⇄ #video、#quote 内の付け外し）は buildPostEmbed に任せる。
	const media = postEmbedMedia(record.embed);
	if (!media && (opts.video || images !== undefined))
		throw new Error('This post embed does not support media');
	let videoView: PostVideoView | null | undefined;
	if (media && opts.video) {
		let next: PostVideoRecord | undefined;
		if (opts.video.kind === 'keep') {
			if (!media.video) throw new Error('The existing video is unavailable');
			next = { ...media.video };
			if (opts.video.alt) next.alt = opts.video.alt;
			else delete next.alt;
			if (opts.video.contentWarning) next.contentWarning = true;
			else delete next.contentWarning;
		} else if (opts.video.kind === 'new') {
			next = opts.video.record;
		}
		media.video = next;
		const cid = next ? blobRefCid(next.video) : undefined;
		videoView = cid
			? {
					...blueskyVideoUrls(s.did, cid),
					...(next?.alt ? { alt: next.alt } : {}),
					...(next?.contentWarning ? { contentWarning: true } : {}),
					...(next?.aspectRatio ? { aspectRatio: next.aspectRatio } : {}),
				}
			: null;
	}
	let imageViews: PostImage[] | undefined;
	if (media && images !== undefined) {
		if (collection !== DOCUMENT && images.length > 4)
			throw new Error('A post can contain at most four images');
		const storedImages = media.images;
		const existingIndexes = images
			.filter(
				(image): image is Extract<PostEditImage, { kind: 'existing' }> => image.kind === 'existing',
			)
			.map((image) => image.sourceIndex);
		if (
			new Set(existingIndexes).size !== existingIndexes.length ||
			existingIndexes.some(
				(index) => !Number.isInteger(index) || index < 0 || index >= storedImages.length,
			)
		) {
			throw new Error('The existing image order is invalid');
		}

		const uploaded = new Map<string, { stored: StoredPostImage; view: PostImage }>();
		await Promise.all(
			images
				.filter((image): image is Extract<PostEditImage, { kind: 'new' }> => image.kind === 'new')
				.map(async (image) => {
					const response = await agent.com.atproto.repo.uploadBlob(image.blob, {
						encoding: image.blob.type,
					});
					const cid = blobRefCid(response.data.blob);
					if (!cid) throw new Error('Could not resolve the uploaded image');
					uploaded.set(image.id, {
						stored: {
							image: response.data.blob,
							alt: image.alt,
							...(image.contentWarning ? { contentWarning: true } : {}),
							aspectRatio: image.aspectRatio,
						},
						view: {
							url: `/api/blob/${encodeURIComponent(s.did)}/${encodeURIComponent(cid)}`,
							alt: image.alt,
							...(image.contentWarning ? { contentWarning: true } : {}),
							aspectRatio: image.aspectRatio,
						},
					});
				}),
		);

		media.images = images.map((image): StoredPostImage => {
			if (image.kind === 'new') {
				const result = uploaded.get(image.id);
				if (!result) throw new Error('The uploaded image is unavailable');
				return result.stored;
			}
			const stored = storedImages[image.sourceIndex];
			const updated: StoredPostImage = {
				...stored,
				alt: image.alt,
				...(image.aspectRatio ? { aspectRatio: image.aspectRatio } : {}),
			};
			if (image.contentWarning) updated.contentWarning = true;
			else delete updated.contentWarning;
			return updated;
		});
		imageViews = images.map((image): PostImage => {
			if (image.kind === 'new') {
				const result = uploaded.get(image.id);
				if (!result) throw new Error('The uploaded image is unavailable');
				return result.view;
			}
			return {
				url: image.previewUrl,
				alt: image.alt,
				...(image.contentWarning ? { contentWarning: true } : {}),
				...(image.aspectRatio ? { aspectRatio: image.aspectRatio } : {}),
			};
		});
	}
	if (media && (opts.video || images !== undefined)) {
		const embed = buildPostEmbed(media);
		if (embed) record.embed = embed;
		else delete record.embed;
	}

	if (collection !== DOCUMENT && draft.linkCards.length > MAX_POST_LINK_CARDS)
		throw new Error('A post can contain at most four link cards');
	const storedLinkCards = Array.isArray(record.linkCards)
		? (record.linkCards as StoredPostLinkCard[])
		: [];
	const existingCardIndexes = draft.linkCards.flatMap((card) =>
		card.sourceIndex === undefined ? [] : [card.sourceIndex],
	);
	if (
		new Set(existingCardIndexes).size !== existingCardIndexes.length ||
		existingCardIndexes.some(
			(index) => !Number.isInteger(index) || index < 0 || index >= storedLinkCards.length,
		)
	) {
		throw new Error('The existing link card order is invalid');
	}

	const uploadedCardThumbs = await Promise.all(
		draft.linkCards.map(async (card) => {
			if (!card.thumbnail) return undefined;
			const response = await agent.com.atproto.repo.uploadBlob(card.thumbnail, {
				encoding: card.thumbnail.type,
			});
			const cid = blobRefCid(response.data.blob);
			if (!cid) throw new Error('Could not resolve the uploaded link card thumbnail');
			return { blob: response.data.blob, cid };
		}),
	);
	const orderedLinkCards = draft.linkCards.map((card, index): StoredPostLinkCard => {
		const existing = card.sourceIndex === undefined ? undefined : storedLinkCards[card.sourceIndex];
		const thumb = uploadedCardThumbs[index]?.blob ?? existing?.thumb;
		return {
			uri: card.uri,
			title: card.title,
			...(card.description ? { description: card.description } : {}),
			...(thumb ? { thumb } : {}),
		};
	});
	const linkCardViews: LinkCardView[] = draft.linkCards.map((card, index) => {
		const existing = card.sourceIndex === undefined ? undefined : storedLinkCards[card.sourceIndex];
		const storedCid = blobRefCid(existing?.thumb);
		const thumb = uploadedCardThumbs[index]
			? `/api/blob/${encodeURIComponent(s.did)}/${encodeURIComponent(uploadedCardThumbs[index].cid)}`
			: card.previewUrl ||
				(storedCid
					? `/api/blob/${encodeURIComponent(s.did)}/${encodeURIComponent(storedCid)}`
					: undefined);
		return {
			uri: card.uri,
			title: card.title,
			...(card.description ? { description: card.description } : {}),
			...(thumb ? { thumb } : {}),
		};
	});
	if (orderedLinkCards.length) record.linkCards = orderedLinkCards;
	else delete record.linkCards;
	let savedRecord = record;
	if (collection === DOCUMENT) {
		// coverImage は lexicon で 1MB 未満。新規作成と同じく、超える先頭画像はカバーにしない。
		const first = postEmbedMedia(record.embed)?.images[0]?.image;
		const cover = first && usableAsCoverImage(first) ? first : undefined;
		const originalTitle = typeof original.title === 'string' ? original.title : '';
		const publishedAt = typeof original.publishedAt === 'string' ? original.publishedAt : '';
		const site = typeof original.site === 'string' ? original.site : '';
		if (!originalTitle || !publishedAt || !site) throw new Error('Invalid blog document');
		savedRecord = {
			...original,
			...buildArticleRecord(
				{
					rkey,
					title: extractTitle(draft.text) ?? originalTitle,
					markdown: draft.text,
					publishedAt,
					nagi: {
						facets: draft.facets,
						langs: draft.langs,
						embed: record.embed,
						linkCards: record.linkCards,
						...(record.botSilent === true ? { botSilent: true } : {}),
						...(record.replyGate === 'bot' || record.replyGate === 'nobody'
							? { replyGate: record.replyGate }
							: {}),
					},
					...(original.labels ? { labels: original.labels } : {}),
					...(cover ? { coverImage: cover } : {}),
				},
				site,
			),
			updatedAt: new Date().toISOString(),
		};
		if (!cover) delete savedRecord.coverImage;
		if (opts.tags?.length) savedRecord.tags = opts.tags;
		else if (opts.tags) delete savedRecord.tags;
	}

	const response = await indexed(
		agent.com.atproto.repo.putRecord({
			repo: s.did,
			collection,
			rkey,
			validate: false,
			record: savedRecord,
		}),
	);
	return { response, imageViews, linkCardViews, videoView };
}
export async function createReaction(
	subject: { uri: string; cid: string },
	emoji: string | EmojiView,
) {
	const s = current();
	const custom = typeof emoji === 'string' ? undefined : emoji;
	return indexed(
		new Agent(s).com.atproto.repo.createRecord({
			repo: s.did,
			collection: REACTION,
			validate: false,
			record: {
				$type: REACTION,
				subject,
				// カスタム絵文字では emoji はフォールバックテキスト（":name:"）。
				emoji: custom ? custom.name : (emoji as string).normalize('NFC'),
				...(custom ? { bluemoji: bluemojiRefOf(custom) } : {}),
				createdAt: new Date().toISOString(),
			},
		}),
	);
}
export async function createNewsRecord(preview: NewsSubmissionPreview) {
	const s = current();
	return indexed(
		new Agent(s).com.atproto.repo.createRecord({
			repo: s.did,
			collection: NEWS,
			validate: false,
			record: {
				$type: NEWS,
				articleId: preview.articleId,
				url: preview.url,
				titleJa: preview.title,
				sourceName: preview.sourceName,
				sourceUrl: preview.sourceUrl,
				...(preview.publishedAt ? { publishedAt: preview.publishedAt } : {}),
				langs: ['ja'],
				createdAt: new Date().toISOString(),
			},
		}),
	);
}

/**
 * botたんラジオの1回を公開する。rkey を slotKey にするので、同じ回を何度ポストしても
 * レコードは1つ。曲とDJコメントは書かず、AppView が本人の放送履歴から引く。
 */
export async function createRadioRecord(slotKey: string) {
	const s = current();
	const { data } = await indexed(
		new Agent(s).com.atproto.repo.putRecord({
			repo: s.did,
			collection: RADIO,
			rkey: slotKey,
			validate: false,
			record: { $type: RADIO, slotKey, createdAt: new Date().toISOString() },
		}),
	);
	return { uri: data.uri, cid: data.cid };
}

export type OmikujiPaperRecord = {
	title: string;
	items: OmikujiItemView[];
	commentJa?: string;
	commentEn?: string;
};

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);
const definedOnly = <T extends Record<string, unknown>>(value: T) =>
	Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

/**
 * 控えに写す紙（SEASON-09）。表示用の commentStatus は写さず、無い解説は鍵ごと省く。
 * 比較にも使うので、鍵の順序をここで固定する。
 */
export function omikujiPaperRecord(paper: {
	title?: unknown;
	items?: unknown;
	commentJa?: unknown;
	commentEn?: unknown;
}): OmikujiPaperRecord {
	const items = Array.isArray(paper.items) ? paper.items : [];
	return definedOnly({
		title: typeof paper.title === 'string' ? paper.title : '',
		items: items
			.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
			.map((item) =>
				definedOnly({
					key: typeof item.key === 'string' ? item.key : '',
					labelJa: typeof item.labelJa === 'string' ? item.labelJa : '',
					labelEn: typeof item.labelEn === 'string' ? item.labelEn : '',
					commentJa: text(item.commentJa),
					commentEn: text(item.commentEn),
				}),
			),
		commentJa: text(paper.commentJa),
		commentEn: text(paper.commentEn),
	});
}

/** 控えの紙が AppView の紙と違うか。紙の無い旧い控えも違うとみなす。 */
export function omikujiRecordNeedsPaper(
	record: Record<string, unknown>,
	paper: OmikujiPaperView,
): boolean {
	if (typeof record.title !== 'string' || !Array.isArray(record.items)) return true;
	return JSON.stringify(omikujiPaperRecord(record)) !== JSON.stringify(omikujiPaperRecord(paper));
}

/**
 * 初凪のおみくじを結んだ控え（SEASON-09）。rkey は年。紙は写しで、表示と照合には
 * 使わない。書いた直後に ensureRecord で AppView へ取り込ませる（紐に並ぶのはそれから）。
 */
export async function createOmikujiRecord(year: number, slot: number, paper: OmikujiPaperView) {
	const s = current();
	const { data } = await new Agent(s).com.atproto.repo.putRecord({
		repo: s.did,
		collection: OMIKUJI,
		rkey: String(year),
		validate: false,
		record: {
			$type: OMIKUJI,
			year,
			slot,
			createdAt: new Date().toISOString(),
			...omikujiPaperRecord(paper),
		},
	});
	if (get(session) === s) await ensureRecord(data.uri, data.cid, s).catch(() => undefined);
	return { uri: data.uri, cid: data.cid };
}

/**
 * 既にある控えの紙を AppView の紙に合わせる（SEASON-09）。紙以外の値はそのまま残す。
 * 控えが無ければ書かない（本人が消した控えを書き戻さない）。swapRecord を付けるので、
 * 読んでから書くまでに消されたり書き換えられたりしたら PDS が断る。
 */
export async function syncOmikujiRecordPaper(
	paper: OmikujiPaperView,
	s = current(),
): Promise<'written' | 'unchanged' | 'missing'> {
	const agent = new Agent(s);
	const rkey = String(paper.year);
	let existing: { cid?: string; value: Record<string, unknown> };
	try {
		const { data } = await agent.com.atproto.repo.getRecord({
			repo: s.did,
			collection: OMIKUJI,
			rkey,
		});
		existing = { cid: data.cid, value: data.value as Record<string, unknown> };
	} catch (error) {
		if (isRecordNotFound(error)) return 'missing';
		throw error;
	}
	if (!existing.cid) return 'missing';
	if (!omikujiRecordNeedsPaper(existing.value, paper)) return 'unchanged';
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { title, items, commentJa, commentEn, ...rest } = existing.value;
	const { data } = await agent.com.atproto.repo.putRecord({
		repo: s.did,
		collection: OMIKUJI,
		rkey,
		validate: false,
		swapRecord: existing.cid,
		record: { ...rest, $type: OMIKUJI, ...omikujiPaperRecord(paper) },
	});
	if (get(session) === s) await ensureRecord(data.uri, data.cid, s).catch(() => undefined);
	return 'written';
}

export async function deleteOwnNews(uri: string, cid?: string) {
	const s = current();
	const prefix = `at://${s.did}/${NEWS}/`;
	const rkey = uri.startsWith(prefix) ? uri.slice(prefix.length) : '';
	if (!rkey || rkey.includes('/')) throw new Error('News record owner does not match');
	return deleteAndIndex(NEWS, rkey, cid);
}
export async function deleteRecord(collection: string, rkey: string, cid?: string) {
	return deleteAndIndex(collection, rkey, cid);
}
export async function deleteAllNagiRecords() {
	const s = current();
	const agent = new Agent(s);
	const trackedBluemoji: Array<{ rkey: string; subject?: unknown }> = [];
	let bluemojiCursor: string | undefined;
	do {
		const response = await agent.com.atproto.repo.listRecords({
			repo: s.did,
			collection: NAGI_BLUEMOJI,
			limit: 100,
			cursor: bluemojiCursor,
		});
		for (const record of response.data.records) {
			trackedBluemoji.push({
				rkey: record.uri.slice(record.uri.lastIndexOf('/') + 1),
				subject: (record.value as { subject?: unknown }).subject,
			});
		}
		bluemojiCursor = response.data.cursor;
	} while (bluemojiCursor);
	for (const marker of trackedBluemoji) {
		const expectedSubject = `at://${s.did}/${BLUEMOJI_ITEM}/${marker.rkey}`;
		// 壊れた、または別レコードを指すサイドカーから無関係な Bluemoji を消さない。
		if (marker.subject === expectedSubject) {
			try {
				await agent.com.atproto.repo.deleteRecord({
					repo: s.did,
					collection: BLUEMOJI_ITEM,
					rkey: marker.rkey,
				});
			} catch (error) {
				// 本体を個別削除済みなら、孤立したサイドカーの掃除だけ続ける。
				if (!isRecordNotFound(error)) throw error;
			}
		}
		await agent.com.atproto.repo.deleteRecord({
			repo: s.did,
			collection: NAGI_BLUEMOJI,
			rkey: marker.rkey,
		});
	}
	// Nagi がユーザー自身の PDS に作る公開レコードはここですべて消す。
	// コレクションを追加したときは回帰テストの期待値も更新し、全データ削除から漏らさない。
	for (const collection of NAGI_ACCOUNT_DATA_COLLECTIONS) {
		let cursor: string | undefined;
		do {
			const response = await agent.com.atproto.repo.listRecords({
				repo: s.did,
				collection,
				limit: 100,
				cursor,
			});
			for (const record of response.data.records) {
				const rkey = record.uri.slice(record.uri.lastIndexOf('/') + 1);
				await agent.com.atproto.repo.deleteRecord({ repo: s.did, collection, rkey });
			}
			cursor = response.data.cursor;
		} while (cursor);
	}
	// standard.site は Nagi 専用のコレクションではなく、他アプリ（blento.app など）の
	// publication / document が同居しうる。コレクションごと消さず、Nagi が作った分だけ消す。
	// 権限が無いユーザーでは listRecords/deleteRecord が失敗するため、事前に判定する。
	if (await hasOptInScope('standardSite')) {
		await deleteNagiStandardSiteRecords();
	}
	forgetPublicationCache(s.did);
}
export async function putProfile(displayName: string, description: string, draft?: ProfileDraft) {
	const website = normalizeProfileWebsite(draft?.website ?? '');
	if (website === undefined) throw new Error('Invalid website URL');
	const s = current();
	return indexed(
		new Agent(s).com.atproto.repo.putRecord({
			repo: s.did,
			collection: PROFILE,
			rkey: 'self',
			validate: false,
			record: {
				$type: PROFILE,
				displayName,
				description,
				website,
				...(draft?.avatar !== undefined ? { avatar: draft.avatar } : {}),
				createdAt: draft?.createdAt ?? new Date().toISOString(),
			},
		}),
	);
}

/**
 * えもじずかんのコメントを本人の PDS に書く（EMOJI-20・API-43）。
 * 長さは呼び出し側で emojiCommentTextStatus を確かめてから渡すこと（AppView は超えたものを出さない）。
 */
export async function createEmojiComment(subject: string, text: string) {
	const s = current();
	return indexed(
		new Agent(s).com.atproto.repo.createRecord({
			repo: s.did,
			collection: EMOJI_COMMENT,
			validate: false,
			record: {
				$type: EMOJI_COMMENT,
				subject,
				text: text.trim(),
				langs: [languagePreferences.postLanguage],
				createdAt: new Date().toISOString(),
			},
		}),
	);
}

/** 自分のコメントを消す（EMOJI-20）。他人の URI は消そうとしない。 */
export async function deleteEmojiComment(uri: string, cid?: string) {
	const s = current();
	const prefix = `at://${s.did}/${EMOJI_COMMENT}/`;
	const rkey = uri.startsWith(prefix) ? uri.slice(prefix.length) : '';
	if (!rkey || rkey.includes('/')) throw new Error('Emoji comment owner does not match');
	return deleteAndIndex(EMOJI_COMMENT, rkey, cid);
}

/** 作者の意図の上限。**AppView の validateRecord（300字・3000バイト）と揃えること。** */
export const ZENKATSU_NOTE_MAX_GRAPHEMES = 300;
export const ZENKATSU_NOTE_MAX_BYTES = 3000;

/**
 * ゼンカツ！の提出。**rkey はお題の日付そのもの。**
 *
 * こうすると repo 側でも「1日1本」が構造的に決まる（同じ rkey は上書きしかできない）。
 * ただし AppView は先着のみを索引し、消して出し直しても通さないので、上書きは効かない。
 *
 * 所持していない札・クールダウン中の札を書いても AppView が照合して索引しない。
 * つまりこの経路でズルはできないが、無駄弾を撃たないようクライアント側でも選択肢を絞ること。
 */
export async function createZenkatsu(
	themeDate: string,
	cards: { volume: number; id: number }[],
	note?: string,
) {
	const s = current();
	// 作者の意図は任意。空なら項目ごと書かない（AppView は note の有無で判定待ちを決める）。
	const trimmedNote = note?.trim();
	return indexed(
		new Agent(s).com.atproto.repo.putRecord({
			repo: s.did,
			collection: ZENKATSU,
			rkey: themeDate,
			validate: false,
			record: {
				$type: ZENKATSU,
				themeDate,
				cards,
				// 言語は意図の翻訳の原文判定に使う。投稿と同じく投稿言語の設定を書く。
				...(trimmedNote ? { note: trimmedNote, langs: [languagePreferences.postLanguage] } : {}),
				createdAt: new Date().toISOString(),
			},
		}),
	);
}

/**
 * ドローの控えの rkey。
 *
 * **サーバ側 `cardGetRkey()`（shared-configs/src/cards.ts）と同じ綴りでなければならない。**
 * リポジトリが分かれているので共有できない。ズレると「控えたのに索引されない」が
 * エラーも出ないまま起きる。片方を変えるときは必ず両方直すこと。
 */
export function cardGetRkey(
	drawDate: string,
	source: 'my_nagi' | 'reaction' | 'anniversary',
	slot?: number,
): string {
	return source === 'anniversary' ? `${drawDate}-anniv-${slot ?? 0}` : `${drawDate}-${source}`;
}

/**
 * ドローの控えを PDS に書く。**権威ではない。**
 *
 * 引いた結果を決めるのは AppView で、これは「引いた」という控え。AppView は card_draws と
 * 突き合わせて一致しないものを索引しないので、ここに嘘を書いても意味は無い。
 * 控えを置く理由は、リアクションの subject が実在の PDS レコードを要るから。
 *
 * 記念日カードは同じ日に複数ありうるので、card_number に入っている slot まで rkey に含める。
 */
export async function createCardGet(input: {
	drawDate: string;
	source: 'my_nagi' | 'reaction' | 'anniversary';
	volume: number;
	id: number;
}) {
	const s = current();
	// 記念日カードの card_number は 西暦*100 + slot。slot だけを取り出す。
	const slot = input.volume === 0 ? input.id % 100 : undefined;
	return indexed(
		new Agent(s).com.atproto.repo.putRecord({
			repo: s.did,
			collection: CARD_GET,
			rkey: cardGetRkey(input.drawDate, input.source, slot),
			validate: false,
			record: {
				$type: CARD_GET,
				card: { volume: input.volume, id: input.id },
				drawDate: input.drawDate,
				source: input.source,
				createdAt: new Date().toISOString(),
			},
		}),
	);
}

/**
 * 控えを書き損ねたぶんを拾い直す（getCards の unmirroredDraws を渡す）。
 *
 * **履歴の埋め戻しではない。** AppView が返すのは直近2日ぶんだけで、それより前のドローは
 * 控えを持たないまま終わる。ニュースは「今この瞬間の出来事」なので、何ヶ月も前のドローを
 * 後から控えても誰も見ないし、利用者が頼んでいない書き込みを本人の repo へ大量に撃つことになる。
 *
 * ここが拾うのは「引いた直後の書き込みが失敗した」ぶん（オフライン、PDS 落ち、
 * アプリを閉じた）。UR や AAR の日にこれが起きるとニュースに出ないまま終わってしまう。
 */
export async function retryCardGetMirrors(
	draws: {
		drawDate: string;
		source: 'my_nagi' | 'reaction' | 'anniversary';
		volume: number;
		id: number;
	}[],
): Promise<number> {
	let written = 0;
	for (const draw of draws) {
		try {
			await createCardGet(draw);
			written += 1;
		} catch {
			// 1件失敗しても残りは試す。窓の内側なら次回もまた出てくる。
		}
	}
	return written;
}
