/** Push登録を解除するときにAppViewへ送る理由（NOTIFY-14）。 */
export type PushDisableReason =
	| 'explicit_unsubscribe'
	| 'sign_out'
	| 'data_deletion'
	| 'account_removed'
	| 'subscription_lost'
	| 'permission_revoked';

/** 端末全体の購読が無効になった理由。アカウント単位の解除は端末に残さない。 */
export type DevicePushDisableReason = Extract<
	PushDisableReason,
	'explicit_unsubscribe' | 'subscription_lost' | 'permission_revoked'
>;

export interface PushDisableRecord {
	reason: DevicePushDisableReason;
	/** 記録したときのUNIX時刻（ミリ秒）。 */
	at: number;
}

const STORAGE_KEY = 'nagi.push.disable-reason';
const DEVICE_REASONS: readonly DevicePushDisableReason[] = [
	'explicit_unsubscribe',
	'subscription_lost',
	'permission_revoked',
];

/** 端末に購読が無いのを見つけたとき、通知の許可で理由を分ける。 */
export function lostSubscriptionReason(
	permission: NotificationPermission,
): DevicePushDisableReason {
	return permission === 'granted' ? 'subscription_lost' : 'permission_revoked';
}

export function savePushDisableRecord(reason: DevicePushDisableReason, now = Date.now()): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify({ reason, at: now }));
	} catch {
		// 保存できなくてもAppView側の記録は残る。
	}
}

/** この端末の購読が最後に無効になった理由。登録し直した後や記録が無いときは null。 */
export function loadPushDisableRecord(): PushDisableRecord | null {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const value = JSON.parse(raw) as Partial<PushDisableRecord>;
		if (
			typeof value?.at !== 'number' ||
			!DEVICE_REASONS.includes(value.reason as DevicePushDisableReason)
		)
			return null;
		return { reason: value.reason as DevicePushDisableReason, at: value.at };
	} catch {
		return null;
	}
}

export function clearPushDisableRecord(): void {
	try {
		localStorage.removeItem(STORAGE_KEY);
	} catch {
		// 読めない環境では記録もできていない。
	}
}
