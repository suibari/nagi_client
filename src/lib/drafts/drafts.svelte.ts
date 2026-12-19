import type { EmojiSelection, MentionSelection } from '$lib/atproto/facets';
import { MAX_POST_LINK_CARDS, type LinkCardDraft } from '$lib/atproto/records';
import type { DraftContent, DraftSummary, DraftView } from '$lib/api/types';
import {
	ApiRequestError,
	deleteDraft as deleteRemoteDraft,
	getDraft as getRemoteDraft,
	getDrafts as getRemoteDrafts,
	getEmoji,
	putDraft as putRemoteDraft,
} from '$lib/api/appview';
import type { ImageAttachment } from '$lib/images';
import { preferences } from '$lib/preferences/preferences.svelte';
import { get } from 'svelte/store';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { fetchOwnBlob, uploadBlobRef, type BlobRefJson } from '$lib/private-space/blobs';
import { privateStorage } from '$lib/private-space/state.svelte';
import {
	clearDrafts,
	deleteDraft as deleteLocalDraft,
	listDrafts,
	type StoredDraft,
} from './storage';

export type ComposerSnapshot = {
	articleTitle?: string;
	articleTags?: string[];
	text: string;
	attachments: ImageAttachment[];
	linkCards: LinkCardDraft[];
	mentions: MentionSelection[];
	emojis: EmojiSelection[];
	dismissedUrls: string[];
	quoteUri?: string;
};
export type DraftEntry =
	(DraftSummary & { storage: 'appview' }) | (StoredDraft & { storage: 'legacy-device' });
export type DraftSaveTarget = { id: string; createdAt: string };

const remoteContent = (draft: StoredDraft | ComposerSnapshot): DraftContent => ({
	...(draft.articleTitle !== undefined ? { articleTitle: draft.articleTitle } : {}),
	...(draft.articleTags !== undefined ? { articleTags: [...draft.articleTags] } : {}),
	text: draft.text,
	mentions: draft.mentions,
	emojis: (draft.emojis ?? []).map(({ start, end, emoji }) => ({ start, end, uri: emoji.uri })),
	// AppView の下書きは通常投稿と同じく4枚まで。記事で5枚目以降があっても、
	// 本文の URL 行から復元時に取り直されるので、保存は先頭の4枚に絞る。
	linkCards: draft.linkCards
		.slice(0, MAX_POST_LINK_CARDS)
		.map(({ uri, title, description }) => ({ uri, title, description })),
	dismissedUrls: draft.dismissedUrls,
	...(draft.quoteUri ? { quoteUri: draft.quoteUri } : {}),
});

class Drafts {
	entries = $state<DraftEntry[]>([]);
	#did: string | undefined;
	get count() {
		return this.entries.length;
	}

	async load(did: string | undefined) {
		const current = get(session);
		if (this.#did !== did) this.entries = [];
		this.#did = did;
		if (!did) {
			this.entries = [];
			return;
		}
		if (current?.did !== did) return;
		const local = await listDrafts(did);
		if (get(session) !== current) return;
		let remote: DraftSummary[] = [];
		try {
			remote = (await getRemoteDrafts(current)).drafts;
			for (const draft of local.filter((item) => item.images.length === 0)) {
				if (get(session) !== current) return;
				try {
					await putRemoteDraft({
						id: draft.id,
						content: remoteContent(draft),
						createdAt: draft.createdAt,
						updatedAt: draft.updatedAt,
					});
					await deleteLocalDraft(draft.id);
				} catch (error) {
					/* 成功したものだけ削除する。権限未反映時は端末原本を保持する。 */
					if (get(session) !== current) return;
					if (preferences.noteScopeError(error)) break;
				}
			}
			if (get(session) !== current) return;
			remote = (await getRemoteDrafts(current)).drafts;
		} catch (error) {
			if (get(session) === current) preferences.noteScopeError(error);
			/* 新権限が使えない間も旧端末データは消さない。 */
		}
		const remainingLocal = await listDrafts(did);
		if (get(session) !== current || this.#did !== did) return;
		this.entries = [
			...remote.map((draft) => ({ ...draft, storage: 'appview' as const })),
			...remainingLocal.map((draft) => ({ ...draft, storage: 'legacy-device' as const })),
		].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
	}

	async save(
		did: string,
		snapshot: ComposerSnapshot,
		target?: DraftSaveTarget,
	): Promise<DraftView> {
		const current = get(session);
		if (current?.did !== did) throw new Error('Authentication required');
		// 画像を保存できるのは、保存先が自分の PDS の人の下書きだけ（POST-06・POST-13）。
		const withBlobs = privateStorage.isSpace(did);
		if (snapshot.attachments.length && !withBlobs) throw new DraftStorageError('images');
		const now = new Date().toISOString();
		const id = target?.id ?? crypto.randomUUID();
		const existing = this.entries.find((entry) => entry.id === id);
		const createdAt = target?.createdAt ?? existing?.createdAt ?? now;
		try {
			const content = withBlobs ? await withDraftBlobs(current, snapshot) : remoteContent(snapshot);
			if (get(session) !== current) throw new Error('OAuth session changed');
			const saved = await putRemoteDraft({
				id,
				content,
				createdAt,
				updatedAt: now,
			});
			if (get(session) !== current || this.#did !== did) return saved;
			this.entries = [
				{
					id: saved.id,
					text: saved.text,
					articleTitle: saved.articleTitle,
					articleTags: saved.articleTags,
					linkCardCount: saved.linkCards.length,
					createdAt: saved.createdAt,
					updatedAt: saved.updatedAt,
					storage: 'appview' as const,
				},
				...this.entries.filter((entry) => entry.id !== saved.id),
			].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
			return saved;
		} catch (error) {
			if (get(session) === current) preferences.noteScopeError(error);
			if (error instanceof ApiRequestError && error.code === 'draft_limit')
				throw new DraftStorageError('limit');
			throw error;
		}
	}

	async restore(
		id: string,
	): Promise<(StoredDraft & { missingImages?: number; kept?: boolean }) | undefined> {
		const entry = this.entries.find((item) => item.id === id);
		const current = get(session);
		if (!entry || !current || current.did !== this.#did) return;
		let draft: StoredDraft & { missingImages?: number };
		let removal: Promise<unknown>;
		if (entry.storage === 'legacy-device') {
			draft = entry;
			removal = deleteLocalDraft(id);
		} else {
			const remote = await getRemoteDraft(id, current);
			if (get(session) !== current) return;
			const emojis = (
				await Promise.all(
					remote.emojis.map(async (selection) => {
						const result = await getEmoji(selection.uri).catch(() => undefined);
						return result
							? { start: selection.start, end: selection.end, emoji: result.emoji }
							: undefined;
					}),
				)
			).filter((value): value is EmojiSelection => Boolean(value));
			if (get(session) !== current) return;
			const blobs = await restoreDraftBlobs(current, remote);
			if (get(session) !== current) return;
			draft = {
				...remote,
				did: current.did,
				mentions: remote.mentions as MentionSelection[],
				emojis,
				images: blobs.images,
				linkCards: blobs.linkCards,
				...(blobs.missingImages ? { missingImages: blobs.missingImages } : {}),
			};
			removal = deleteRemoteDraft(id);
		}
		// 取得できた内容は、元の下書きを消せなくても返す。その下書きは一覧に残す（POST-15）。
		const kept = await removal.then(
			() => false,
			(error) => {
				console.error('[drafts] restored draft was not removed', error);
				return true;
			},
		);
		if (get(session) !== current) return;
		if (kept) return { ...draft, kept: true };
		this.entries = this.entries.filter((item) => item.id !== id);
		return draft;
	}

	async remove(id: string) {
		const entry = this.entries.find((item) => item.id === id);
		const current = get(session);
		if (!entry || !current || current.did !== this.#did) return;
		if (entry.storage === 'legacy-device') await deleteLocalDraft(id);
		else await deleteRemoteDraft(id);
		if (get(session) === current) this.entries = this.entries.filter((item) => item.id !== id);
	}

	/** AppView側は全データ削除済みなので、移行未完了の端末原本だけを消す。 */
	async clear(did: string) {
		await clearDrafts(did);
		if (this.#did === did) this.entries = [];
	}
}

/** 下書きの画像とリンクカードのサムネイルを上げ、space の下書きの中身にする（POST-13）。 */
async function withDraftBlobs(
	current: OAuthSession,
	snapshot: ComposerSnapshot,
): Promise<DraftContent> {
	const content = remoteContent(snapshot);
	const images = await Promise.all(
		snapshot.attachments.slice(0, MAX_DRAFT_IMAGES).map(async (attachment) => ({
			image: (await uploadBlobRef(current, attachment.blob)) as BlobRefJson,
			alt: attachment.alt,
			...(attachment.contentWarning ? { contentWarning: true as const } : {}),
			aspectRatio: attachment.aspectRatio,
		})),
	);
	if (get(session) !== current) throw new Error('OAuth session changed');
	const cards = snapshot.linkCards.slice(0, MAX_POST_LINK_CARDS);
	const linkCards = await Promise.all(
		content.linkCards.map(async (card, index) => {
			const thumbnail = cards[index]?.thumbnail;
			// サムネイルが上げられなくても、文字情報だけで下書きは保存する（再取得はできる）。
			const thumb = thumbnail
				? await uploadBlobRef(current, thumbnail).catch(() => undefined)
				: undefined;
			return thumb ? { ...card, thumb } : card;
		}),
	);
	return { ...content, linkCards, ...(images.length ? { images } : {}) };
}

/** 下書きの画像とサムネイルを本人の PDS から読み戻す。読めない画像は数えて知らせる（POST-13）。 */
async function restoreDraftBlobs(
	current: OAuthSession,
	remote: DraftView,
): Promise<{
	images: StoredDraft['images'];
	linkCards: StoredDraft['linkCards'];
	missingImages: number;
}> {
	let missingImages = 0;
	const images = (
		await Promise.all(
			(remote.images ?? []).map(async (image) => {
				try {
					const blob = await fetchOwnBlob(current, image.image);
					return {
						id: crypto.randomUUID(),
						blob,
						alt: image.alt,
						...(image.contentWarning ? { contentWarning: true } : {}),
						aspectRatio: image.aspectRatio ?? (await aspectRatioOf(blob)),
					};
				} catch {
					missingImages++;
					return undefined;
				}
			}),
		)
	).filter((image): image is NonNullable<typeof image> => Boolean(image));
	const linkCards = await Promise.all(
		remote.linkCards.map(async ({ thumb, ...card }) => {
			if (!thumb) return card;
			// サムネイルを読めなければ、文字情報だけ戻す（LinkCardEditor が取り直す）。
			const thumbnail = await fetchOwnBlob(current, thumb).catch(() => undefined);
			return thumbnail ? { ...card, thumbnail } : card;
		}),
	);
	return { images, linkCards, missingImages };
}

async function aspectRatioOf(blob: Blob) {
	try {
		const bitmap = await createImageBitmap(blob);
		const ratio = { width: bitmap.width, height: bitmap.height };
		bitmap.close();
		return ratio;
	} catch {
		return { width: 1, height: 1 };
	}
}

const MAX_DRAFT_IMAGES = 4;

export class DraftStorageError extends Error {
	constructor(readonly code: 'limit' | 'images') {
		super(code);
	}
}
export const drafts = new Drafts();
