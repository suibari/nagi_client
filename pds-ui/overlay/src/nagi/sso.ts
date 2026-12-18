import { getRequestUriFromUrl } from '../lib/oauth';

export interface SsoProvider {
	provider: string;
	name: string;
	icon: string;
}

const FEATURED: readonly string[] = ['google', 'discord', 'github'];
const PROVIDERS_TIMEOUT_MS = 2500;
const ATTEMPT_KEY = 'nagi_sso_attempt';

export function arrangeProviders(providers: readonly SsoProvider[]): {
	featured: SsoProvider[];
	others: SsoProvider[];
} {
	return {
		featured: FEATURED.flatMap((id) => providers.filter(({ provider }) => provider === id)),
		others: providers
			.filter(({ provider }) => !FEATURED.includes(provider))
			.toSorted((a, b) => a.name.localeCompare(b.name)),
	};
}

/** 一覧が無くてもほかの方法で進めるので、失敗は空として扱う。 */
export async function loadProviders(): Promise<SsoProvider[]> {
	try {
		const response = await fetch('/oauth/sso/providers', {
			signal: AbortSignal.timeout(PROVIDERS_TIMEOUT_MS),
		});
		if (!response.ok) return [];
		const data = await response.json();
		return data.providers ?? [];
	} catch (error) {
		console.error('Failed to load external services', error);
		return [];
	}
}

export async function startSso(provider: string): Promise<string> {
	const requestUri = getRequestUriFromUrl();
	const response = await fetch('/oauth/sso/initiate', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		// 上流の register は、登録済みの人をエラーにする。login は登録済みなら続け、未登録なら登録へ進む。
		body: JSON.stringify({ provider, action: 'login', request_uri: requestUri }),
	});
	const data = await response.json();
	if (!response.ok || !data.redirect_url) {
		throw new Error(response.status === 429 ? 'rate limited' : (data.message ?? data.error));
	}
	rememberAttempt();
	return data.redirect_url;
}

// 失敗してエラー画面へ戻されるとき、サーバーは元の認可要求を渡さない。戻り先を控えておく。
function rememberAttempt(): void {
	const { pathname, search } = window.location;
	sessionStorage.setItem(ATTEMPT_KEY, `${pathname}${search}`);
}

export function lastAttemptUrl(): string | null {
	const url = sessionStorage.getItem(ATTEMPT_KEY);
	return url?.startsWith('/app/oauth/') ? url : null;
}

const ERROR_KEYS: readonly (readonly [RegExp, string])[] = [
	[/^access_denied/i, 'denied'],
	[/rate|too many/i, 'rateLimited'],
	[/authorization request|request_uri/i, 'expired'],
	[/session expired|missing code|callback|exchange|user information|provider/i, 'failed'],
];

export function ssoErrorKey(message: string): string {
	const key = ERROR_KEYS.find(([pattern]) => pattern.test(message))?.[1];
	if (!key) return 'nagi.errors.generic';
	return key === 'rateLimited' ? 'nagi.errors.rateLimited' : `nagi.sso.errors.${key}`;
}

const NAMES: Record<string, string> = {
	google: 'Google',
	discord: 'Discord',
	github: 'GitHub',
	gitlab: 'GitLab',
};

export const providerName = (provider: string): string => NAMES[provider] ?? provider;
