import data from './announcements.json';

export type AnnouncementText = { ja: string; en: string };
/** 重要は、ゲストにも出し、Push を送れる（UI-19・NOTIFY-13）。 */
export type AnnouncementImportance = 'normal' | 'important';
export type Announcement = {
	/** 公開後は変えない。閉じた記録・リアクション対象の rkey・ページ内リンクを兼ねる。 */
	id: string;
	importance: AnnouncementImportance;
	publishedAt: string;
	expiresAt: string;
	/** 取り下げ。過去分からも消える。 */
	withdrawn?: boolean;
	title: AnnouncementText;
	body: AnnouncementText;
	links: { label: AnnouncementText; href: string }[];
	/** 運営者の repo に置いたレコード。まだ無ければリアクションを出さない。 */
	subject?: { uri: string; cid: string };
};

export const announcements = data.announcements as Announcement[];

const published = (items: readonly Announcement[], now: number, guest: boolean) =>
	items.filter(
		(item) =>
			!item.withdrawn &&
			Date.parse(item.publishedAt) <= now &&
			(!guest || item.importance === 'important'),
	);
const newestFirst = (a: Announcement, b: Announcement) =>
	Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

/** 過去分の一覧（UI-21）。期限切れは残し、取り下げと公開前は出さない。 */
export function listAnnouncements(
	items: readonly Announcement[],
	{ now, guest }: { now: number; guest: boolean },
): Announcement[] {
	return published(items, now, guest).sort(newestFirst);
}

/** 公開中でまだ閉じていないもの（UI-19）。重要を先に、同じ重要度なら新しいものを先に並べる。 */
export function unreadAnnouncements(
	items: readonly Announcement[],
	{ now, guest, closed }: { now: number; guest: boolean; closed: readonly string[] },
): Announcement[] {
	const rank = (item: Announcement) => (item.importance === 'important' ? 0 : 1);
	return published(items, now, guest)
		.filter((item) => now < Date.parse(item.expiresAt) && !closed.includes(item.id))
		.sort((a, b) => rank(a) - rank(b) || newestFirst(a, b));
}

/** サインインの手続きの途中では出さない。 */
const SIGN_IN_PATHS = ['/login', '/onboarding', '/oauth', '/switch-account'];
export const showsAnnouncements = (pathname: string) =>
	!SIGN_IN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
