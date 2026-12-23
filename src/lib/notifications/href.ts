import type { NotificationView } from '$lib/api/types';
import { postPageHref } from '$lib/feed/post-follow.svelte';
import { adventDayFromReasonUri } from '$lib/advent/advent';

/** 投稿以外の通知は専用画面へ、投稿は記事・返信の種類に合うページへ。 */
export function notificationHref(item: NotificationView, viewerDid?: string): string {
	if (item.type === 'diary') return `/diary${item.diary ? `?date=${item.diary.date}` : ''}`;
	if (item.type === 'analysis') return viewerDid ? `/profile/${viewerDid}` : '/notifications';
	// 名刺の候補は、通知の一覧で選べないとき（Push の通知・読めなかったとき）は設定から選ぶ（NOTIFY-18）。
	if (item.type === 'cardCandidate') return '/settings/business-card';
	if (item.type === 'gift') return '/cards?tab=board';
	if (item.type === 'emoji') return '/emoji?tab=generate';
	if (item.type === 'chronicle') return '/diary?tab=chronicle';
	// 感情グラフは「アクティビティ」の既定タブにある。
	if (item.type === 'mood') return '/diary';
	// アドカレは開いた先で手紙の開封演出が始まる。
	if (item.type === 'advent') {
		const day = adventDayFromReasonUri(item.reasonUri);
		return day ? `/advent?day=${day}` : '/advent';
	}
	const collection = item.subjectUri.slice('at://'.length).split('/')[1];
	if (
		item.cardSubject ||
		collection === 'com.suibari.nagi.cardGet' ||
		collection === 'com.suibari.nagi.zenkatsu'
	)
		return '/cards';
	// 付随する post が別の投稿を指す場合、その記事属性で subject の行き先を変えない。
	return postPageHref(item.post?.uri === item.subjectUri ? item.post : { uri: item.subjectUri });
}
