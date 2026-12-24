import { injectUmami } from '$lib/analytics/umami';

injectUmami(__NAGI_UMAMI_WEBSITE_ID__);

export const ssr = false;
export const prerender = false;
