import type { OAuthSession } from '$lib/oauth/session.svelte';
import { computeBlobCid } from '$lib/atproto/cid';
import { SpaceCallError } from './pds';
import { privateSpaceUri } from './records';

/**
 * space のレコードから参照する blob（POST-13・POST-14）。上げるのは公開 repo と同じ
 * `com.atproto.repo.uploadBlob` で、space のレコードが参照している間は PDS が消さない。
 */
export type BlobRefJson = {
	$type: 'blob';
	ref: { $link: string };
	mimeType: string;
	size: number;
};

/**
 * このセッションで上げた blob。下書きの自動保存のたびに同じ画像を上げ直さないため、
 * 手元で計算した CID（PDS の uploadBlob が返す ref と同じ値）で引く。
 */
const uploaded = new Map<string, BlobRefJson>();

export async function uploadBlobRef(session: OAuthSession, blob: Blob): Promise<BlobRefJson> {
	const cid = await computeBlobCid(blob);
	const key = `${session.did}:${cid}`;
	const cached = uploaded.get(key);
	if (cached) return cached;
	const response = await session.fetchHandler('/xrpc/com.atproto.repo.uploadBlob', {
		method: 'POST',
		headers: { 'content-type': blob.type || 'application/octet-stream' },
		body: blob,
	});
	const body = (await response.json().catch(() => ({}))) as {
		blob?: BlobRefJson;
		error?: string;
		message?: string;
	};
	if (!response.ok || !body.blob)
		throw new SpaceCallError(response.status, body.error, body.message ?? 'uploadBlob failed');
	const ref: BlobRefJson = {
		$type: 'blob',
		ref: { $link: body.blob.ref.$link },
		mimeType: body.blob.mimeType,
		size: body.blob.size,
	};
	uploaded.set(key, ref);
	return ref;
}

/**
 * 本人の space から blob を読む。下書きの画像の復元に使う。
 * space からしか参照されていない blob は、公開の `com.atproto.sync.getBlob` では返らない
 * （BlobNotFound）。本人の OAuth で `com.atproto.space.getBlob` を呼ぶ。
 */
export async function fetchOwnBlob(session: OAuthSession, ref: BlobRefJson): Promise<Blob> {
	const params = new URLSearchParams({
		space: privateSpaceUri(session.did),
		repo: session.did,
		cid: ref.ref.$link,
	});
	const response = await session.fetchHandler(`/xrpc/com.atproto.space.getBlob?${params}`, {
		method: 'GET',
	});
	if (!response.ok) throw new SpaceCallError(response.status, undefined, 'getBlob failed');
	const blob = await response.blob();
	return blob.type ? blob : new Blob([blob], { type: ref.mimeType });
}
