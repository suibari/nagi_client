/** 閉じたお知らせの端末側の記録。ゲストとアカウントごとに分ける。 */
export const announcementsClosedKey = (did?: string) =>
	`nagi.announcements-closed.v1.${encodeURIComponent(did ?? 'guest')}`;

export function readClosedAnnouncements(did?: string): string[] {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(announcementsClosedKey(did)) ?? '[]');
		return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
	} catch {
		return [];
	}
}

export function writeClosedAnnouncements(ids: readonly string[], did?: string) {
	try {
		localStorage.setItem(announcementsClosedKey(did), JSON.stringify(ids));
	} catch {
		// 保存できない端末でも、開いているあいだは閉じたままにする。
	}
}
