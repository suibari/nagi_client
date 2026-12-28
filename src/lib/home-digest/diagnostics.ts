import { HOME_DIGEST_DIAGNOSTIC_PATH, trackUmami } from '$lib/analytics/umami';
import { displayMode } from '$lib/oauth/diagnostics';

/** SEO-21: おるすばんbotたん取得の診断。固定値だけを送り、個人情報は送らない。 */
export type HomeDigestTrigger =
	'viewer' | 'visibility' | 'focus' | 'periodic' | 'home-tab' | 'push';
export type HomeDigestSkipReason =
	'oauth-not-ready' | 'no-session' | 'switch-off' | 'hidden' | 'throttled' | 'in-flight';
export type HomeDigestFetchResult =
	'updated' | 'empty' | 'failed' | 'unauthorized' | 'not-implemented';

export type HomeDigestDiagnostic =
	| { event: 'skipped'; trigger: HomeDigestTrigger; reason: HomeDigestSkipReason }
	| { event: 'fetch'; trigger: HomeDigestTrigger; result: HomeDigestFetchResult };

export function reportHomeDigestDiagnostic(diagnostic: HomeDigestDiagnostic): void {
	try {
		const { event, ...detail } = diagnostic;
		const properties = { ...detail, display: displayMode() };
		console.info(`[home-digest] ${event}`, properties);
		trackUmami(`home_digest_${event}`, HOME_DIGEST_DIAGNOSTIC_PATH, properties);
	} catch {
		// 計測の失敗をまとめの取得へ波及させない。
	}
}
