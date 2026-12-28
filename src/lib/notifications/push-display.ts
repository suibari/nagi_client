/** SWの通知の見た目と開き先（NOTIFY-10）。SWは単体テストしにくいので、判断だけここに置く。 */

/** この端末で2つ以上のアカウントがPushを登録しているときだけ、宛先を添える。 */
export function pushNotificationBody(
	payload: { body?: string; recipientHandle?: string },
	installationCount: number,
): string {
	const body = payload.body ?? '';
	if (!payload.recipientHandle || installationCount < 2) return body;
	return body ? `@${payload.recipientHandle} · ${body}` : `@${payload.recipientHandle}`;
}

/**
 * 通知を押したときの開き先。おるすばんbotたん（NOTIFY-19）はホームタブを開く。
 * スマホのまとめはホームタブにしか出ないため。ホームタブが無い人は先頭のタブが開く。
 */
export function pushUrl(payload: { type?: string; url?: string }): string {
	if (payload.type === 'homeDigest') return '/?tab=home';
	return payload.url ?? '/notifications';
}

/** 宛先が分かる通知は、アプリ側でそのアカウントへ切り替えてから開かせる。 */
export function pushClickTarget(data: { url?: string; recipientDid?: string } | undefined): string {
	const url = data?.url ?? '/notifications';
	if (!data?.recipientDid) return url;
	return `/switch-account?${new URLSearchParams({ did: data.recipientDid, next: url })}`;
}

/** 通知一覧に行を持つ通知だけが、アプリバッジの対象になる（おるすばんbotたんは NOTIFY-19）。 */
const PUSH_ONLY_TYPES = new Set(['announcement', 'homeDigest']);
export const countsTowardBadge = (type: string | undefined): boolean =>
	!PUSH_ONLY_TYPES.has(type ?? '') && !type?.startsWith('bluesky');
