import type { RouteId } from '$app/types';
import type { SignupHost } from '$lib/oauth/signup-hosts';
import { parseSignupCtaPageType, type SignupAttribution } from './signup-page-type';
import { NAGI_PUBLIC_ORIGIN } from '$lib/standardsite/types';

export const UMAMI_SCRIPT_ORIGIN = 'https://cloud.umami.is';
export const UMAMI_SCRIPT_SRC = `${UMAMI_SCRIPT_ORIGIN}/script.js`;
const UMAMI_SCRIPT_SELECTOR = `script[src="${UMAMI_SCRIPT_SRC}"]`;
const PRODUCTION_HOSTNAME = new URL(NAGI_PUBLIC_ORIGIN).hostname;
export const OAUTH_DIAGNOSTIC_PATH = '/oauth';
export const PUSH_DIAGNOSTIC_PATH = '/push';
export const HOME_DIGEST_DIAGNOSTIC_PATH = '/home-digest';
export type DiagnosticPath =
	typeof OAUTH_DIAGNOSTIC_PATH | typeof PUSH_DIAGNOSTIC_PATH | typeof HOME_DIGEST_DIAGNOSTIC_PATH;

type UmamiEventData = Record<string, string | number | boolean | null>;
type UmamiPayload = {
	website: string;
	hostname: string;
	language: string;
	screen: string;
	name?: string;
	url: string;
	referrer?: string;
	data?: UmamiEventData;
};
type SignupCtaEvent = 'signup_cta_impression' | 'signup_cta_click';
type SignupAuthEvent =
	'signup_auth_submit' | 'signup_oauth_start' | 'signup_oauth_success' | 'signup_complete';
type SignupChoiceEvent = 'signup_create_account_click' | 'signup_hosting_provider_select';

export type SignupAuthPath = 'existing_account' | 'create_account';

export function parseSignupAuthPath(value: unknown): SignupAuthPath | undefined {
	if (value === 'existing_account' || value === 'create_account') return value;
}

declare global {
	interface Window {
		umami?: {
			track(name: string, data?: UmamiEventData): void | Promise<void>;
			track(buildPayload: (payload: UmamiPayload) => UmamiPayload): void | Promise<void>;
		};
	}
}

/** SEO-08: サイトIDがあり、本番のホスト名で開いたときだけ読み込む。 */
export function shouldLoadUmami(websiteId: string, hostname: string): boolean {
	return websiteId.trim() !== '' && hostname === PRODUCTION_HOSTNAME;
}

export function injectUmami(websiteId: string): void {
	if (typeof document === 'undefined') return;
	if (!shouldLoadUmami(websiteId, location.hostname)) return;
	if (doNotTrackEnabled()) return;
	if (document.querySelector(UMAMI_SCRIPT_SELECTOR)) return;
	const script = document.createElement('script');
	script.defer = true;
	script.src = UMAMI_SCRIPT_SRC;
	script.dataset.websiteId = websiteId.trim();
	script.dataset.domains = PRODUCTION_HOSTNAME;
	script.dataset.excludeSearch = 'true';
	script.dataset.excludeHash = 'true';
	script.dataset.doNotTrack = 'true';
	document.head.appendChild(script);
}

function doNotTrackEnabled(): boolean {
	const browser = window as Window & { doNotTrack?: string | number };
	const navigator = browser.navigator as Navigator & { msDoNotTrack?: string | number };
	const dntSignals = [navigator.doNotTrack, browser.doNotTrack, navigator.msDoNotTrack];
	return dntSignals.some((signal) => signal === '1' || signal === 1 || signal === 'yes');
}

function externalReferrerOrigin(): string {
	try {
		const referrer = new URL(document.referrer);
		if (referrer.protocol === 'http:' || referrer.protocol === 'https:') {
			if (referrer.origin !== location.origin) return referrer.origin;
		}
	} catch {
		// 直接流入では document.referrer は空になる。
	}
	return '';
}

export function activeUmamiScript(): HTMLScriptElement | undefined {
	if (typeof window === 'undefined' || typeof document === 'undefined') return;
	const script = document.querySelector<HTMLScriptElement>(UMAMI_SCRIPT_SELECTOR);
	if (
		script &&
		shouldLoadUmami(script.dataset.websiteId ?? '', location.hostname) &&
		!doNotTrackEnabled()
	) {
		return script;
	}
}

export function trackSignupEvent(
	name: SignupCtaEvent,
	routeId: RouteId,
	ctaPageType?: SignupAttribution,
): void;
export function trackSignupEvent(
	name: SignupAuthEvent,
	routeId: RouteId,
	ctaPageType: SignupAttribution | undefined,
	authPath: SignupAuthPath,
): void;
export function trackSignupEvent(
	name: 'signup_create_account_click',
	routeId: '/login',
	ctaPageType: SignupAttribution | undefined,
	authPath: 'create_account',
): void;
export function trackSignupEvent(
	name: 'signup_hosting_provider_select',
	routeId: '/login',
	ctaPageType: SignupAttribution | undefined,
	authPath: 'create_account',
	hostingProvider: SignupHost,
): void;
export function trackSignupEvent(
	name: SignupCtaEvent | SignupAuthEvent | SignupChoiceEvent,
	routeId: RouteId,
	ctaPageType?: SignupAttribution,
	authPath?: SignupAuthPath,
	hostingProvider?: SignupHost,
): void {
	const path = parseSignupAuthPath(authPath);
	const isCta = name === 'signup_cta_impression' || name === 'signup_cta_click';
	const isHostSelection = name === 'signup_hosting_provider_select';
	if (!isCta && !path) return;
	if (isHostSelection && hostingProvider !== 'bluesky' && hostingProvider !== 'nagi') return;
	if (!activeUmamiScript()) return;
	trackUmami(name, routeId, {
		cta_page_type: parseSignupCtaPageType(ctaPageType) ?? 'unattributed',
		...(!isCta && path ? { auth_path: path } : {}),
		...(isHostSelection && hostingProvider ? { hosting_provider: hostingProvider } : {}),
	});
}

export function trackUmami(
	name: string,
	path: RouteId | DiagnosticPath,
	data: UmamiEventData,
): void {
	if (typeof window === 'undefined') return;
	try {
		const referrer = externalReferrerOrigin();
		const result = window.umami?.track(({ website, hostname, language, screen }) => ({
			website,
			hostname,
			language,
			screen,
			name,
			url: path,
			referrer,
			data,
		}));
		void result?.catch(() => undefined);
	} catch {
		// トラッカーによる障害を認証・画面遷移へ波及させない。
	}
}
