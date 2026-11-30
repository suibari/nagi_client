import { goto } from '$app/navigation';
import { page } from '$app/state';
import { fromStore, get } from 'svelte/store';
import { oauthReady, session } from '$lib/oauth/session.svelte';
import { signupCtaPageType } from './signup-page-type';
import { signupTrackerScript, trackSignupEvent } from './umami';

const ready = fromStore(oauthReady);
const signedIn = fromStore(session);
let view = $state.raw({ path: '', impression: false });

export function updateSignupCtaView(url: URL): void {
	const path = url.pathname + url.search;
	if (view.path !== path) view = { path, impression: false };
}

export function observeSignupCta(link: Element): void {
	$effect(() => {
		const current = view;
		const route = page.route.id;
		if (!current.path || !route || !ready.current || signedIn.current || current.impression) return;
		const script = signupTrackerScript();
		if (!script || typeof IntersectionObserver === 'undefined') return;

		const observer = new IntersectionObserver(
			(entries) => {
				const entry = entries.at(-1);
				if (
					!entry?.isIntersecting ||
					entry.intersectionRect.width * entry.intersectionRect.height <= 0 ||
					document.visibilityState !== 'visible' ||
					getComputedStyle(link).visibility !== 'visible' ||
					!link.isConnected ||
					current !== view ||
					current.impression ||
					!get(oauthReady) ||
					get(session)
				)
					return;

				current.impression = true;
				observer.disconnect();
				trackSignupEvent('signup_cta_impression', route, signupCtaPageType(route));
			},
			{ threshold: Number.EPSILON },
		);

		function observe() {
			observer.disconnect();
			if (window.umami && document.visibilityState === 'visible' && !current.impression) {
				observer.observe(link);
			}
		}

		observe();
		script.addEventListener('load', observe);
		document.addEventListener('visibilitychange', observe);
		return () => {
			observer.disconnect();
			script.removeEventListener('load', observe);
			document.removeEventListener('visibilitychange', observe);
		};
	});
}

export function signupCtaNavigation(event: MouseEvent): (() => void) | undefined {
	if (event.defaultPrevented) return;
	const route = page.route.id;
	const ctaPageType =
		get(oauthReady) && !get(session) && route ? signupCtaPageType(route) : undefined;
	if (route && ctaPageType) trackSignupEvent('signup_cta_click', route, ctaPageType);
	if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
		return;

	event.preventDefault();
	return () => {
		void goto('/login', { state: { signupCtaPageType: ctaPageType } }).catch(() => undefined);
	};
}

export function onSignupCtaClick(event: MouseEvent): void {
	signupCtaNavigation(event)?.();
}
