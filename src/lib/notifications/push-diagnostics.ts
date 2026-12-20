import { PUSH_DIAGNOSTIC_PATH } from '$lib/analytics/umami';
import { displayMode, sendDiagnosticEvent } from '$lib/oauth/diagnostics';

/** SEO-15 */
export type PushDiagnostic =
	| { event: 'subscribed'; created: boolean }
	| { event: 'unsubscribed'; trigger: 'settings' | 'account_removed' }
	| { event: 'subscription-lost'; installations: number }
	| { event: 'subscription-repaired' }
	| { event: 'server-invalidated' };

const MAX_INSTALLATIONS = 5;

function permission(): NotificationPermission | 'unsupported' {
	try {
		return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
	} catch {
		return 'unsupported';
	}
}

export function reportPushDiagnostic(diagnostic: PushDiagnostic): void {
	try {
		const { event, ...detail } = diagnostic;
		const properties = {
			...detail,
			...('installations' in detail
				? { installations: Math.min(MAX_INSTALLATIONS, detail.installations) }
				: {}),
			permission: permission(),
			display: displayMode(),
		};
		console.info(`[push] ${event}`, properties);
		sendDiagnosticEvent(`push_${event.replaceAll('-', '_')}`, PUSH_DIAGNOSTIC_PATH, properties);
	} catch {
		// 計測の失敗をPushの操作へ波及させない。
	}
}
