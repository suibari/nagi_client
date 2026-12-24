import { describe, expect, it } from 'vitest';
import {
	createBrowserClientMetadata,
	createOAuthClientMetadata,
	PRODUCTION_ORIGIN,
	resolveDeploymentKind,
	resolveOAuthDeployment,
} from './deployment';

const PUBLIC_KEY = {
	kty: 'EC',
	crv: 'P-256',
	x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU',
	y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0',
	kid: 'nagi-oauth-client-2026-12-24',
};
const JWKS = JSON.stringify({ keys: [PUBLIC_KEY] });

describe('resolveOAuthDeployment', () => {
	it('uses the public Nagi origin outside Vercel Preview', () => {
		expect(resolveOAuthDeployment({})).toEqual({
			clientOrigin: PRODUCTION_ORIGIN,
			clientId: 'https://nagi.suibari.com/client-metadata.json',
			redirectUri: 'https://nagi.suibari.com/oauth/callback',
		});
	});

	it('uses the stable branch URL for Vercel Preview', () => {
		expect(
			resolveOAuthDeployment({
				VERCEL_ENV: 'preview',
				VERCEL_BRANCH_URL: 'nagi-client-git-develop-suibari.vercel.app',
			}),
		).toEqual({
			clientOrigin: 'https://nagi-client-git-develop-suibari.vercel.app',
			clientId: 'https://nagi-client-git-develop-suibari.vercel.app/client-metadata.json',
			redirectUri: 'https://nagi-client-git-develop-suibari.vercel.app/oauth/callback',
		});
	});

	it('keeps the production origin even when NAGI_CLIENT_ORIGIN is set', () => {
		for (const env of [
			{ VERCEL_ENV: 'production', NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com' },
			{ NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com' },
		]) {
			expect(resolveOAuthDeployment(env)).toEqual({
				clientOrigin: 'https://nagi.suibari.com',
				clientId: 'https://nagi.suibari.com/client-metadata.json',
				redirectUri: 'https://nagi.suibari.com/oauth/callback',
			});
		}
	});

	it('uses NAGI_CLIENT_ORIGIN for the develop Preview instead of the branch URL', () => {
		expect(
			resolveOAuthDeployment({
				VERCEL_ENV: 'preview',
				VERCEL_BRANCH_URL: 'nagi-client-git-develop-suibari.vercel.app',
				NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com',
			}),
		).toEqual({
			clientOrigin: 'https://nagi-dev.suibari.com',
			clientId: 'https://nagi-dev.suibari.com/client-metadata.json',
			redirectUri: 'https://nagi-dev.suibari.com/oauth/callback',
		});
	});

	it('accepts a trailing slash and treats a blank NAGI_CLIENT_ORIGIN as unset', () => {
		const branch = { VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'nagi-client-git-x.vercel.app' };
		expect(
			resolveOAuthDeployment({ ...branch, NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com/' })
				.clientOrigin,
		).toBe('https://nagi-dev.suibari.com');
		expect(resolveOAuthDeployment({ ...branch, NAGI_CLIENT_ORIGIN: ' ' }).clientOrigin).toBe(
			'https://nagi-client-git-x.vercel.app',
		);
	});

	it.each([
		'nagi-dev.suibari.com',
		'http://nagi-dev.suibari.com',
		'https://nagi-dev.suibari.com/oauth/callback',
		'https://nagi-dev.suibari.com?x=1',
		'https://nagi-dev.suibari.com:8443',
		'https://user@nagi-dev.suibari.com',
	])('rejects NAGI_CLIENT_ORIGIN=%s', (value) => {
		expect(() =>
			resolveOAuthDeployment({ VERCEL_ENV: 'preview', NAGI_CLIENT_ORIGIN: value }),
		).toThrow('NAGI_CLIENT_ORIGIN must be an https origin');
	});

	it('refuses to point a Preview at the production origin', () => {
		expect(() =>
			resolveOAuthDeployment({
				VERCEL_ENV: 'preview',
				NAGI_CLIENT_ORIGIN: 'https://nagi.suibari.com',
			}),
		).toThrow('must not be the production origin');
	});

	it('fails Preview builds that cannot determine the stable branch URL', () => {
		expect(() => resolveOAuthDeployment({ VERCEL_ENV: 'preview' })).toThrow(
			'Preview OAuth needs NAGI_CLIENT_ORIGIN',
		);
	});

	it('rejects a branch URL containing a path or protocol', () => {
		expect(() =>
			resolveOAuthDeployment({
				VERCEL_ENV: 'preview',
				VERCEL_BRANCH_URL: 'https://example.vercel.app/callback',
			}),
		).toThrow('VERCEL_BRANCH_URL must be a hostname');
	});
});

describe('createOAuthClientMetadata', () => {
	it('keeps the production metadata unchanged', () => {
		expect(createOAuthClientMetadata(resolveOAuthDeployment({}), 'atproto')).toEqual({
			client_id: 'https://nagi.suibari.com/client-metadata.json',
			client_name: 'Nagi',
			client_uri: 'https://nagi.suibari.com',
			tos_uri: 'https://nagi.suibari.com/terms',
			policy_uri: 'https://nagi.suibari.com/privacy',
			redirect_uris: ['https://nagi.suibari.com/oauth/callback'],
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
			scope: 'atproto',
			token_endpoint_auth_method: 'none',
			application_type: 'web',
			dpop_bound_access_tokens: true,
		});
	});

	it('describes the develop Preview on nagi-dev with the production scope', () => {
		const deployment = resolveOAuthDeployment({
			VERCEL_ENV: 'preview',
			VERCEL_BRANCH_URL: 'nagi-client-git-develop-suibari.vercel.app',
			NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com',
		});
		const scope = 'atproto repo:example.record';
		const production = createOAuthClientMetadata(resolveOAuthDeployment({}), scope);

		expect(createOAuthClientMetadata(deployment, scope)).toEqual({
			...production,
			client_id: 'https://nagi-dev.suibari.com/client-metadata.json',
			client_name: 'Nagi Preview',
			client_uri: 'https://nagi-dev.suibari.com',
			tos_uri: 'https://nagi-dev.suibari.com/terms',
			policy_uri: 'https://nagi-dev.suibari.com/privacy',
			redirect_uris: ['https://nagi-dev.suibari.com/oauth/callback'],
		});
	});

	it('keeps the client ID and callback on the resolved origin', () => {
		const deployment = resolveOAuthDeployment({
			VERCEL_ENV: 'preview',
			VERCEL_BRANCH_URL: 'nagi-client-git-develop-suibari.vercel.app',
		});
		const metadata = createOAuthClientMetadata(deployment, 'atproto repo:example.record');

		expect(metadata).toMatchObject({
			client_id: `${deployment.clientOrigin}/client-metadata.json`,
			client_uri: deployment.clientOrigin,
			redirect_uris: [`${deployment.clientOrigin}/oauth/callback`],
			application_type: 'web',
			scope: 'atproto repo:example.record',
		});
	});
});

describe('Cloudflare Workers Builds（NAGI_DEPLOY_ENV）', () => {
	it('本番のWorkerは定数の本番originのまま', () => {
		expect(
			resolveOAuthDeployment({
				WORKERS_CI: '1',
				NAGI_DEPLOY_ENV: 'production',
				NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com',
			}).clientOrigin,
		).toBe(PRODUCTION_ORIGIN);
	});

	it('nagi-devのWorkerは NAGI_CLIENT_ORIGIN を正規originにする', () => {
		expect(
			resolveOAuthDeployment({
				WORKERS_CI: '1',
				NAGI_DEPLOY_ENV: 'preview',
				NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com',
			}),
		).toEqual({
			clientOrigin: 'https://nagi-dev.suibari.com',
			clientId: 'https://nagi-dev.suibari.com/client-metadata.json',
			redirectUri: 'https://nagi-dev.suibari.com/oauth/callback',
		});
	});

	it('Previewで NAGI_CLIENT_ORIGIN が無ければビルドを止める（ブランチURLの代わりは無い）', () => {
		expect(() => resolveOAuthDeployment({ WORKERS_CI: '1', NAGI_DEPLOY_ENV: 'preview' })).toThrow(
			'Preview OAuth needs NAGI_CLIENT_ORIGIN',
		);
	});

	it('Workers Buildsで指定を忘れたら、本番を名乗らずにビルドを止める', () => {
		expect(() => resolveOAuthDeployment({ WORKERS_CI: '1' })).toThrow(
			'NAGI_DEPLOY_ENV is required',
		);
		expect(() => resolveDeploymentKind({ NAGI_DEPLOY_ENV: 'staging' })).toThrow(
			'NAGI_DEPLOY_ENV must be',
		);
	});

	it('Vercelでは VERCEL_ENV を優先し、手元のビルドはどちらでもない', () => {
		expect(resolveDeploymentKind({ VERCEL_ENV: 'preview', NAGI_DEPLOY_ENV: 'production' })).toBe(
			'preview',
		);
		expect(resolveDeploymentKind({ VERCEL_ENV: 'development' })).toBeUndefined();
		expect(resolveDeploymentKind({})).toBeUndefined();
	});
});

describe('confidential client metadata（AUTH-24）', () => {
	it('stays a public client without NAGI_OAUTH_CLIENT_JWKS', () => {
		for (const value of [undefined, '', '   ']) {
			const deployment = resolveOAuthDeployment({ NAGI_OAUTH_CLIENT_JWKS: value });
			expect(deployment.clientJwks).toBeUndefined();
			expect(createOAuthClientMetadata(deployment, 'atproto')).toEqual(
				createBrowserClientMetadata(deployment, 'atproto'),
			);
		}
	});

	it('names private_key_jwt and publishes only the public key', () => {
		const deployment = resolveOAuthDeployment({ NAGI_OAUTH_CLIENT_JWKS: JWKS });
		const publicClient = createBrowserClientMetadata(deployment, 'atproto');
		expect(createOAuthClientMetadata(deployment, 'atproto')).toEqual({
			...publicClient,
			token_endpoint_auth_method: 'private_key_jwt',
			token_endpoint_auth_signing_alg: 'ES256',
			jwks: { keys: [{ ...PUBLIC_KEY, alg: 'ES256', use: 'sig' }] },
		});
	});

	it('keeps the library on the public client so it never needs the private key', () => {
		const deployment = resolveOAuthDeployment({ NAGI_OAUTH_CLIENT_JWKS: JWKS });
		const metadata = createBrowserClientMetadata(deployment, 'atproto');
		expect(metadata.token_endpoint_auth_method).toBe('none');
		expect(metadata).not.toHaveProperty('jwks');
	});

	it('reads the key on production and Preview builds alike', () => {
		for (const env of [
			{ VERCEL_ENV: 'production' },
			{ VERCEL_ENV: 'preview', NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com' },
		]) {
			expect(
				resolveOAuthDeployment({ ...env, NAGI_OAUTH_CLIENT_JWKS: JWKS }).clientJwks?.keys[0].kid,
			).toBe(PUBLIC_KEY.kid);
		}
	});

	it('stops the build when the private key is pasted', () => {
		const leaked = JSON.stringify({ keys: [{ ...PUBLIC_KEY, d: 'secret' }] });
		expect(() => resolveOAuthDeployment({ NAGI_OAUTH_CLIENT_JWKS: leaked })).toThrow(
			/private key material/,
		);
		// 鍵1つだけを貼った（JWKSで包まなかった）ときも止める。
		expect(() =>
			resolveOAuthDeployment({ NAGI_OAUTH_CLIENT_JWKS: JSON.stringify({ ...PUBLIC_KEY, d: 'x' }) }),
		).toThrow();
	});

	it.each([
		['not JSON', '{'],
		['no keys', JSON.stringify({ keys: [] })],
		['a bare key', JSON.stringify(PUBLIC_KEY)],
		['no kid', JSON.stringify({ keys: [{ ...PUBLIC_KEY, kid: '' }] })],
		['another curve', JSON.stringify({ keys: [{ ...PUBLIC_KEY, crv: 'P-384' }] })],
		['an RSA key', JSON.stringify({ keys: [{ kty: 'RSA', n: 'x', e: 'AQAB', kid: 'r' }] })],
		['another algorithm', JSON.stringify({ keys: [{ ...PUBLIC_KEY, alg: 'ES384' }] })],
		['an encryption key', JSON.stringify({ keys: [{ ...PUBLIC_KEY, use: 'enc' }] })],
	])('stops the build for %s', (_name, value) => {
		expect(() => resolveOAuthDeployment({ NAGI_OAUTH_CLIENT_JWKS: value })).toThrow(
			/NAGI_OAUTH_CLIENT_JWKS/,
		);
	});
});
