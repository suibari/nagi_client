import { get } from 'svelte/store';
import { ApiRequestError, deleteKossoriPost } from '$lib/api/appview';
import {
	blobRefCid,
	uploadPostAssets,
	type PostAssets,
	type PostDraft,
} from '$lib/atproto/records';
import { PostSubmissionError } from '$lib/post/submission-error';
import { session } from '$lib/oauth/session.svelte';
import { APPVIEW_DID } from '$lib/post/appview-uri';
import { handOffPrivateSpace } from './controller';
import { deleteRecord, putRecord, SpaceCallError } from './pds';
import { PRIVATE, record } from './records';
import { privateStorage } from './state.svelte';

/**
 * 保存先が自分の PDS の人のこっそり投稿（POST-13）。本人の PDS の space に置き、AppView に
 * 取り込ませる。URI は今のこっそりと同じ AppView 発行のもので、rkey は space のレコードのまま。
 * rkey は投稿時刻を含む TID にしない（URI がどこかに出ても投稿時刻が分からないように）。
 */
const kossoriUri = (rkey: string) => `at://${APPVIEW_DID}/com.suibari.nagi.post/${rkey}`;

function opaqueRkey(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	return btoa(String.fromCharCode(...bytes))
		.replaceAll('+', '-')
		.replaceAll('/', '_')
		.replace(/=+$/, '');
}

const toBlobJson = (blob: unknown) => {
	const ref = blob as { mimeType?: string; size?: number };
	return {
		$type: 'blob' as const,
		ref: { $link: blobRefCid(blob) ?? '' },
		mimeType: ref.mimeType ?? 'image/jpeg',
		size: ref.size ?? 0,
	};
};

export async function createSpaceKossoriPost(
	draft: PostDraft,
	assets?: PostAssets,
): Promise<{ uri: string; cid: string }> {
	const current = get(session);
	if (!current) throw new Error('Authentication required');
	// 添付は画像だけ（POST-04）。リンクカードと動画は投稿欄が外している。
	const { images } = assets ?? (await uploadPostAssets(draft));
	const rkey = opaqueRkey();
	try {
		const { cid } = await putRecord(
			current,
			record(PRIVATE.kossoriPost, rkey, {
				text: draft.text,
				facets: draft.facets,
				langs: draft.langs,
				createdAt: draft.createdAt,
				kossori: true,
				...(draft.botSilent && { botSilent: true }),
				...(draft.silentReply && { silentReply: true }),
				...(draft.replyGate && { replyGate: draft.replyGate }),
				...(draft.reply && { reply: draft.reply }),
				...(images.length && {
					embed: {
						$type: 'com.suibari.nagi.post#images',
						images: images.map((image) => ({ ...image, image: toBlobJson(image.image) })),
					},
				}),
			}),
		);
		// 書いた直後に取り込ませる。スレッドへの追従と botたんの返信はこれで始まる。
		await handOffPrivateSpace({ force: true });
		return { uri: kossoriUri(rkey), cid };
	} catch (cause) {
		// space の権限が無いセッション（移行より前のログイン）。Nagi へ代わりに保存はせず、
		// 再認可を案内する（POST-13・AUTH-09）。
		if (cause instanceof SpaceCallError && cause.status === 403) privateStorage.needsReauth = true;
		throw new PostSubmissionError('record-create', cause);
	}
}

/**
 * こっそり投稿を消す。保存先が自分の PDS の間は space から消して取り込ませ、AppView に残る
 * 移す前のこっそり投稿は今までどおり AppView から消す。Nagi に戻した後に space 由来の投稿を
 * 消したときは、AppView が知らせるので space のレコードも消す。
 */
export async function deleteKossori(uri: string): Promise<{ deleted: boolean }> {
	const current = get(session);
	const rkey = uri.slice(uri.lastIndexOf('/') + 1);
	if (current && privateStorage.isSpace(current.did)) {
		await deleteRecord(current, PRIVATE.kossoriPost, rkey);
		await handOffPrivateSpace({ force: true });
		try {
			return await deleteKossoriPost(uri);
		} catch (error) {
			// space 由来の投稿は、取り込みで消えている（400）か、まだ残っていて AppView が断る（409）。
			// どちらも space からは消えているので成功として扱う。
			if (error instanceof ApiRequestError && (error.status === 400 || error.status === 409))
				return { deleted: true };
			throw error;
		}
	}
	const result = (await deleteKossoriPost(uri)) as { deleted: boolean; privateSpace?: boolean };
	if (result.privateSpace && current)
		await deleteRecord(current, PRIVATE.kossoriPost, rkey).catch(() => undefined);
	return result;
}
