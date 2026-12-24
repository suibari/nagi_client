import { describe, expect, it } from 'vitest';
import {
	createOAuthClientMetadata,
	PRODUCTION_ORIGIN,
	resolveDeploymentKind,
	resolveOAuthDeployment,
} from './deployment';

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
