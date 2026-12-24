export const PRODUCTION_ORIGIN = 'https://nagi.suibari.com';

export type OAuthDeployment = {
	clientOrigin: `https://${string}`;
	clientId: `https://${string}`;
	redirectUri: `https://${string}`;
};

type DeploymentEnvironment = Readonly<Record<string, string | undefined>>;

function httpsOrigin(hostname: string, variableName: string): `https://${string}` {
	const url = new URL(`https://${hostname}`);
	if (url.hostname !== hostname || url.pathname !== '/' || url.search || url.hash || url.port) {
		throw new Error(`${variableName} must be a hostname without a path or protocol`);
	}
	return url.origin as `https://${string}`;
}

function configuredOrigin(value: string, variableName: string): `https://${string}` {
	const url = URL.canParse(value) ? new URL(value) : undefined;
	if (
		!url ||
		url.protocol !== 'https:' ||
		url.pathname !== '/' ||
		url.search ||
		url.hash ||
		url.port ||
		url.username ||
		url.password ||
		!(value === url.origin || value === `${url.origin}/`)
	) {
		throw new Error(`${variableName} must be an https origin without a path`);
	}
	return url.origin as `https://${string}`;
}

function previewOrigin(env: DeploymentEnvironment): `https://${string}` {
	const configured = env.NAGI_CLIENT_ORIGIN?.trim();
	if (configured) {
		const origin = configuredOrigin(configured, 'NAGI_CLIENT_ORIGIN');
		// Preview のメタデータで本番の client_id を名乗らせない（AUTH-01）。
		if (origin === PRODUCTION_ORIGIN) {
			throw new Error('NAGI_CLIENT_ORIGIN must not be the production origin');
		}
		return origin;
	}
	if (env.VERCEL_BRANCH_URL) return httpsOrigin(env.VERCEL_BRANCH_URL, 'VERCEL_BRANCH_URL');
	throw new Error(
		'Preview OAuth needs NAGI_CLIENT_ORIGIN, or VERCEL_BRANCH_URL on Vercel (enable system environment variables).',
	);
}

export type DeploymentKind = 'production' | 'preview';

/**
 * ビルドがどのデプロイ先に向けたものか（AUTH-01・SEO-08）。Vercel は VERCEL_ENV、
 * Cloudflare Workers Builds は自前の NAGI_DEPLOY_ENV で示す。どちらも無ければ手元のビルド。
 */
export function resolveDeploymentKind(env: DeploymentEnvironment): DeploymentKind | undefined {
	if (env.VERCEL_ENV) {
		if (env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview') return env.VERCEL_ENV;
		return undefined;
	}
	const configured = env.NAGI_DEPLOY_ENV?.trim();
	if (configured === 'production' || configured === 'preview') return configured;
	if (configured) throw new Error('NAGI_DEPLOY_ENV must be "production" or "preview"');
	// 指定を忘れた nagi-dev のビルドが本番の client_id を名乗らないよう、Workers Builds では必須にする。
	if (env.WORKERS_CI) throw new Error('NAGI_DEPLOY_ENV is required in Workers Builds');
	return undefined;
}

/** AUTH-01: 本番は定数の origin のまま。NAGI_CLIENT_ORIGIN は Preview でだけ読む。 */
export function resolveOAuthDeployment(env: DeploymentEnvironment): OAuthDeployment {
	const clientOrigin =
		resolveDeploymentKind(env) === 'preview' ? previewOrigin(env) : PRODUCTION_ORIGIN;

	return {
		clientOrigin,
		clientId: `${clientOrigin}/client-metadata.json` as `https://${string}`,
		redirectUri: `${clientOrigin}/oauth/callback` as `https://${string}`,
	};
}

export function createOAuthClientMetadata(deployment: OAuthDeployment, scope: string) {
	return {
		client_id: deployment.clientId,
		client_name: deployment.clientOrigin === PRODUCTION_ORIGIN ? 'Nagi' : 'Nagi Preview',
		client_uri: deployment.clientOrigin,
		tos_uri: `${deployment.clientOrigin}/terms`,
		policy_uri: `${deployment.clientOrigin}/privacy`,
		redirect_uris: [deployment.redirectUri] as [`https://${string}`, ...`https://${string}`[]],
		grant_types: ['authorization_code', 'refresh_token'] as ['authorization_code', 'refresh_token'],
		response_types: ['code'] as ['code'],
		scope,
		token_endpoint_auth_method: 'none' as const,
		application_type: 'web' as const,
		dpop_bound_access_tokens: true,
	};
}
