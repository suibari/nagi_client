import { dev } from '$app/environment';
import { injectAnalytics } from '@vercel/analytics/sveltekit';
import { injectUmami } from '$lib/analytics/umami';
import { isAnalyticsFreePath } from '$lib/analytics/excluded-paths';
import { redactComposeIntentUrl } from '$lib/compose-intent/intent';
import { redactOAuthAnalyticsUrl } from '$lib/oauth/diagnostics';

// AUTH-16: 直接開いた引っ越しの画面では解析を読み込まない。入口はページを読み込み直して開く。
if (typeof location === 'undefined' || !isAnalyticsFreePath(location.pathname)) {
	injectAnalytics({
		mode: dev ? 'development' : 'production',
		beforeSend: (event) => redactComposeIntentUrl(redactOAuthAnalyticsUrl(event)),
	});
	injectUmami(__NAGI_UMAMI_WEBSITE_ID__);
}

export const ssr = false;
export const prerender = false;
