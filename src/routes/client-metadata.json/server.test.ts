import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted((): Record<string, string | undefined> => ({}));
vi.mock('$env/dynamic/private', () => ({ env }));

const { GET } = await import('./+server');
const { FULL_SCOPE } = await import('$lib/oauth/client');

async function metadata() {
	const response = GET();
	expect(response.headers.get('content-type')).toContain('application/json');
	return response.json();
}

describe('/client-metadata.json', () => {
	beforeEach(() => {
		for (const key of Object.keys(env)) delete env[key];
	});

	it('serves the production metadata on the production build', async () => {
		Object.assign(env, {
			VERCEL_ENV: 'production',
			NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com',
		});
		expect(await metadata()).toMatchObject({
			client_id: 'https://nagi.suibari.com/client-metadata.json',
			client_name: 'Nagi',
			client_uri: 'https://nagi.suibari.com',
			redirect_uris: ['https://nagi.suibari.com/oauth/callback'],
			scope: FULL_SCOPE,
		});
	});

	it('serves nagi-dev metadata on the develop Preview', async () => {
		Object.assign(env, {
			VERCEL_ENV: 'preview',
			VERCEL_BRANCH_URL: 'nagi-client-git-develop-suibari.vercel.app',
			NAGI_CLIENT_ORIGIN: 'https://nagi-dev.suibari.com',
		});
		expect(await metadata()).toMatchObject({
			client_id: 'https://nagi-dev.suibari.com/client-metadata.json',
			client_name: 'Nagi Preview',
			client_uri: 'https://nagi-dev.suibari.com',
			redirect_uris: ['https://nagi-dev.suibari.com/oauth/callback'],
			scope: FULL_SCOPE,
		});
	});

	it('keeps other Previews on their branch URL', async () => {
		Object.assign(env, {
			VERCEL_ENV: 'preview',
			VERCEL_BRANCH_URL: 'nagi-client-git-feature-suibari.vercel.app',
		});
		expect(await metadata()).toMatchObject({
			client_id: 'https://nagi-client-git-feature-suibari.vercel.app/client-metadata.json',
			client_name: 'Nagi Preview',
			redirect_uris: ['https://nagi-client-git-feature-suibari.vercel.app/oauth/callback'],
			scope: FULL_SCOPE,
		});
	});
});
