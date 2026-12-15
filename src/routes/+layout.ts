import { dev } from '$app/environment';
import { injectAnalytics } from '@vercel/analytics/sveltekit';
import { injectUmami } from '$lib/analytics/umami';
import { redactComposeIntentUrl } from '$lib/compose-intent/intent';
import { redactOAuthAnalyticsUrl } from '$lib/oauth/diagnostics';

injectAnalytics({
	mode: dev ? 'development' : 'production',
	beforeSend: (event) => redactComposeIntentUrl(redactOAuthAnalyticsUrl(event)),
});
injectUmami(__NAGI_UMAMI_WEBSITE_ID__);

export const ssr = false;
export const prerender = false;
