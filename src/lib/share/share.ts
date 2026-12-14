import type { RouteId } from '$app/types';
import { activeUmamiScript, trackUmami } from '$lib/analytics/umami';
import { SITE_ORIGIN } from '$lib/seo/seo';

export const SHARE_DESTINATIONS = ['nagi', 'bluesky', 'x', 'copy_link', 'save_image'] as const;
export type ShareDestination = (typeof SHARE_DESTINATIONS)[number];

export const SHARE_KINDS = [
	'advent',
	'wrapped',
	'omikuji',
	'name_card',
	'bot_now',
	'blog',
	'news',
] as const;
export type ShareKind = (typeof SHARE_KINDS)[number];

/** Nagiのページの絶対URL。プリレンダなど location が無いときは正規のオリジンを使う。 */
export const nagiPageUrl = (path: string, origin = globalThis.location?.origin ?? SITE_ORIGIN) =>
	new URL(path, origin).toString();

/**
 * 英語で見ている人のシェアは、リンク先のOGPと共有画像も英語にする（SEO-07）。
 * 日本語は既定なので付けない。
 */
export function withShareLang(url: string, locale: 'ja' | 'en'): string {
	if (locale !== 'en' || !url) return url;
	const parsed = new URL(url);
	parsed.searchParams.set('lang', 'en');
	return parsed.toString();
}

/** Nagi・Blueskyの投稿欄に入れる本文。文とリンクを1つの本文にする。 */
export const shareBody = (text: string, url: string) => `${text}\n${url}`;

export const blueskyShareUrl = (text: string, url: string) =>
	`https://bsky.app/intent/compose?text=${encodeURIComponent(shareBody(text, url))}`;

export const xShareUrl = (text: string, url: string) =>
	`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;

const isDestination = (value: unknown): value is ShareDestination =>
	(SHARE_DESTINATIONS as readonly unknown[]).includes(value);
const isKind = (value: unknown): value is ShareKind =>
	(SHARE_KINDS as readonly unknown[]).includes(value);

/** SEO-12: 許可値だけを送る。共有するURLや文は送らない。 */
export function trackShareClick(
	destination: ShareDestination,
	kind: ShareKind,
	routeId: RouteId | null,
): void {
	if (!routeId || !isDestination(destination) || !isKind(kind)) return;
	if (!activeUmamiScript()) return;
	trackUmami('share_click', routeId, { destination, share_kind: kind });
}
