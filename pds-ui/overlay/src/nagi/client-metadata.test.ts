import { describe, expect, it } from 'vitest';
import metadata from '../../public/oauth-client-metadata.json';

describe('AUTH-16 account manager client name', () => {
	it('names the account manager Nagi', () => {
		expect(metadata.client_name).toBe('Nagi');
	});

	// サーバーが配信時に __FRONTEND_HOSTNAME__ を自分のホスト名に置き換える。
	it('keeps the hostname placeholder for the server to fill in', () => {
		expect(metadata.client_id).toBe('https://__FRONTEND_HOSTNAME__/oauth-client-metadata.json');
		expect(metadata.client_uri).toBe('https://__FRONTEND_HOSTNAME__');
		expect(metadata.redirect_uris).toEqual(['https://__FRONTEND_HOSTNAME__/app/']);
	});
});
