import { blobKey } from '$lib/blog/inlineImages';

/** Bluesky の画像CDNのプリセット（MEDIA-07）。 */
export type ThumbnailPreset = 'feed_thumbnail' | 'avatar_thumbnail' | 'avatar';

const CDN_ORIGIN = 'https://cdn.bsky.app';
const DID = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;
const CDN_AVATAR =
	/^\/img\/avatar\/plain\/(did:[a-z]+:[a-zA-Z0-9._:%-]+)\/([a-zA-Z0-9]+)(@[a-z]+)?$/;

const cdnUrl = (preset: ThumbnailPreset, did: string, cid: string) =>
	`${CDN_ORIGIN}/img/${preset}/plain/${did}/${cid}@jpeg`;

/**
 * AppView の blob（`/api/blob/<did>/<cid>`）を指す画像 URL を、Bluesky CDN の縮小版の URL にする。
 * Bluesky の API が返す `avatar` プリセットの URL も、avatar_thumbnail を求められたら置き換える。
 * 対象外の URL は undefined（呼び出し側は元の URL をそのまま使う）。
 */
export function thumbnailUrl(url: string, preset: ThumbnailPreset): string | undefined {
	const key = blobKey(url);
	if (key) {
		const slash = key.lastIndexOf('/');
		const did = key.slice(0, slash);
		return DID.test(did) ? cdnUrl(preset, did, key.slice(slash + 1)) : undefined;
	}
	if (preset !== 'avatar_thumbnail') return undefined;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return undefined;
	}
	if (parsed.origin !== CDN_ORIGIN) return undefined;
	const match = CDN_AVATAR.exec(parsed.pathname);
	return match ? cdnUrl(preset, match[1], match[2]) : undefined;
}

/**
 * 画像の読み込み失敗を知らせる attachment。`onerror` 属性や `use:` だと SSR が
 * `onerror="this.__e=event"` を出力し、本番の CSP（script-src はハッシュのみ）で止められる。
 * hydration 後に listener を付け、それまでに失敗していた画像もその場で知らせる。
 */
export function onImageError(callback: () => void) {
	return (node: HTMLImageElement) => {
		node.addEventListener('error', callback);
		// 失敗済みの画像は complete かつ naturalWidth が 0（遅延読み込み前は complete にならない）。
		if (node.complete && node.naturalWidth === 0 && node.getAttribute('src')) callback();
		return () => node.removeEventListener('error', callback);
	};
}
