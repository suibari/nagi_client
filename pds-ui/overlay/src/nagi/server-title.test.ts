import { describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { initServerConfig, setHasLogo, setServerName } from '../lib/serverConfig.svelte';

describe('AUTH-16 tab title and icon', () => {
	it('keeps Nagi even when the server keeps the upstream name and has no logo', async () => {
		document.head.innerHTML =
			'<title>Nagi</title><link rel="icon" type="image/png" href="/nagi_icon.png" />';
		vi.spyOn(api, 'getServerConfig').mockResolvedValue({
			serverName: 'Tranquil PDS',
			primaryColor: null,
			primaryColorDark: null,
			secondaryColor: null,
			secondaryColorDark: null,
			logoCid: null,
		} as Awaited<ReturnType<typeof api.getServerConfig>>);
		await initServerConfig();
		setServerName('Tranquil PDS');
		setHasLogo(false);
		expect(document.title).toBe('Nagi');
		expect(document.querySelector('link[rel~="icon"]')).toHaveAttribute('href', '/nagi_icon.png');
	});
});
