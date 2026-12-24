export const PRODUCTION_ORIGIN = 'https://nagi.suibari.com';

/** client-metadata.json の jwks に載せる公開鍵（AUTH-24）。秘密鍵はAppViewにだけ置く。 */
export type ClientPublicJwk = {
	kty: 'EC';
	crv: 'P-256';
	x: string;
	y: string;
	kid: string;
	alg: 'ES256';
	use: 'sig';
};

export type OAuthDeployment = {
	clientOrigin: `https://${string}`;
	clientId: `https://${string}`;
	redirectUri: `https://${string}`;
	/** あるときだけ confidential client（private_key_jwt）になる。 */
	clientJwks?: { keys: ClientPublicJwk[] };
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

// JWK の秘密の成分（EC の d、RSA の p・q など、対称鍵の k）。
const PRIVATE_JWK_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'];

function publicJwk(value: unknown): ClientPublicJwk {
	const jwk = (value ?? {}) as Record<string, unknown>;
	// 公開する metadata に秘密鍵を載せないよう、成分が1つでもあればビルドを止める。
	if (PRIVATE_JWK_MEMBERS.some((member) => member in jwk)) {
		throw new Error('NAGI_OAUTH_CLIENT_JWKS must not contain private key material');
	}
	const { kty, crv, x, y, kid, alg, use } = jwk;
	if (
		kty !== 'EC' ||
		crv !== 'P-256' ||
		typeof x !== 'string' ||
		typeof y !== 'string' ||
		typeof kid !== 'string' ||
		!kid ||
		(alg !== undefined && alg !== 'ES256') ||
		(use !== undefined && use !== 'sig')
	) {
		throw new Error('NAGI_OAUTH_CLIENT_JWKS keys must be ES256 (P-256) public keys with a kid');
	}
	return { kty, crv, x, y, kid, alg: 'ES256', use: 'sig' };
}

function clientJwks(env: DeploymentEnvironment): OAuthDeployment['clientJwks'] {
	const raw = env.NAGI_OAUTH_CLIENT_JWKS?.trim();
	if (!raw) return undefined;
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new Error('NAGI_OAUTH_CLIENT_JWKS must be a JWKS JSON object');
	}
	const keys = (parsed as { keys?: unknown } | null)?.keys;
	if (!Array.isArray(keys) || !keys.length) {
		throw new Error('NAGI_OAUTH_CLIENT_JWKS must have at least one key');
	}
	return { keys: keys.map(publicJwk) };
}

/**
 * AUTH-01: 本番は定数の origin のまま。NAGI_CLIENT_ORIGIN は Preview でだけ読む。
 * NAGI_OAUTH_CLIENT_JWKS は本番でも読む（AUTH-24。切り替えをビルド変数の設定で行う）。
 */
export function resolveOAuthDeployment(env: DeploymentEnvironment): OAuthDeployment {
	const clientOrigin =
		resolveDeploymentKind(env) === 'preview' ? previewOrigin(env) : PRODUCTION_ORIGIN;
	const jwks = clientJwks(env);

	return {
		clientOrigin,
		clientId: `${clientOrigin}/client-metadata.json` as `https://${string}`,
		redirectUri: `${clientOrigin}/oauth/callback` as `https://${string}`,
		...(jwks ? { clientJwks: jwks } : {}),
	};
}

/** ブラウザのライブラリに渡す metadata。ライブラリは公開クライアントのまま動かす（AUTH-24）。 */
export function createBrowserClientMetadata(deployment: OAuthDeployment, scope: string) {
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

/** /client-metadata.json で配る metadata。公開鍵があれば confidential client を名乗る（AUTH-24）。 */
export function createOAuthClientMetadata(deployment: OAuthDeployment, scope: string) {
	const metadata = createBrowserClientMetadata(deployment, scope);
	if (!deployment.clientJwks) return metadata;
	return {
		...metadata,
		token_endpoint_auth_method: 'private_key_jwt' as const,
		token_endpoint_auth_signing_alg: 'ES256' as const,
		jwks: deployment.clientJwks,
	};
}
