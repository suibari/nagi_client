import type { Announcement } from './announcements';

/** AppView から読めないときに出す、最後に受け取った一覧（UI-19）。全員に同じ内容なのでアカウントでは分けない。 */
const KEY = 'nagi.announcements.v1';

const isText = (value: unknown) => {
	const { ja, en } = (value ?? {}) as Record<string, unknown>;
	return typeof ja === 'string' && typeof en === 'string';
};
/** 全画面に出すので、形の壊れた1件のために画面ごと落とさない。 */
export const readableAnnouncements = (value: unknown): Announcement[] =>
	(Array.isArray(value) ? value : []).filter(
		(item): item is Announcement =>
			typeof item?.id === 'string' &&
			isText(item.title) &&
			isText(item.body) &&
			Array.isArray(item.links) &&
			item.links.every(
				(link: { label?: unknown; href?: unknown } | null) =>
					isText(link?.label) && /^(?:\/(?![/\\])|https:\/\/)/.test(String(link?.href)),
			) &&
			Date.parse(item.publishedAt) < Date.parse(item.expiresAt),
	);

export function readCachedAnnouncements(): Announcement[] | undefined {
	try {
		const saved = localStorage.getItem(KEY);
		return saved ? readableAnnouncements(JSON.parse(saved)) : undefined;
	} catch {
		return undefined;
	}
}

export function writeCachedAnnouncements(items: readonly Announcement[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(items));
	} catch {
		// 保存できない端末でも、読めているあいだは出せる。
	}
}
