import type { RouteId } from '$app/types';

const pageTypes = {
	'/': 'home',
	'/about': 'about',
	'/feed': 'feed',
	'/global': 'feed',
	'/affirmation': 'feed',
	'/thread/[did]/[rkey]': 'thread_detail',
	'/blog': 'blog_list',
	'/blog/[did]/[rkey]': 'blog_detail',
	'/news': 'news_list',
	'/news/[rkey]': 'news_detail',
} as const satisfies Partial<Record<RouteId, string>>;

export type SignupCtaPageType = (typeof pageTypes)[keyof typeof pageTypes] | 'other';
export type SignupAttribution = SignupCtaPageType | 'unattributed';
const allowedPageTypes = new Set<string>([...Object.values(pageTypes), 'other']);

export function signupCtaPageType(route: RouteId): SignupCtaPageType {
	return Object.hasOwn(pageTypes, route) ? pageTypes[route as keyof typeof pageTypes] : 'other';
}

export function parseSignupCtaPageType(value: unknown): SignupCtaPageType | undefined {
	if (typeof value === 'string' && allowedPageTypes.has(value)) return value as SignupCtaPageType;
}
