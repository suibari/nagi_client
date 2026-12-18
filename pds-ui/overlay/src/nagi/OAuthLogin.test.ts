import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initI18n } from '../lib/i18n';
import OAuthLogin from '../routes/OAuthLogin.svelte';

let authorizeBody: Record<string, unknown> | null = null;

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});

beforeEach(async () => {
	localStorage.clear();
	localStorage.setItem('tranquil-pds-locale', 'ja');
	await initI18n();
	authorizeBody = null;
	window.location.pathname = '/app/oauth/login';
	window.location.search = '?request_uri=urn%3Atest';
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, request?: RequestInit) => {
			const url = String(input);
			if (url.includes('describeServer')) {
				return json({ availableUserDomains: ['.nagi.nexus'], inviteCodeRequired: false });
			}
			if (url.includes('/oauth/sso/providers')) return json({ providers: [] });
			if (url.startsWith('/oauth/authorize') && request?.method === 'POST') {
				authorizeBody = JSON.parse(String(request.body));
				return json({ error: 'invalid' }, 400);
			}
			return json({});
		}),
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

async function openLogin() {
	render(OAuthLogin);
	await waitFor(() => expect(screen.getByText('.nagi.nexus')).toBeInTheDocument());
	return screen.getByLabelText('ハンドル') as HTMLInputElement;
}

async function logIn(field: HTMLInputElement, value: string) {
	await fireEvent.input(field, { target: { value } });
	await fireEvent.input(document.getElementById('password')!, { target: { value: 'secret' } });
	await fireEvent.submit(field.closest('form')!);
	await waitFor(() => expect(authorizeBody).not.toBeNull());
}

describe('AUTH-16 login handle field', () => {
	it('asks only for the name and logs in with the full handle', async () => {
		const field = await openLogin();
		expect(field).toHaveAttribute('placeholder', 'yourname');
		await logIn(field, 'Alice');
		expect(authorizeBody).toMatchObject({ username: 'alice.nagi.nexus' });
	});

	it('accepts a pasted full handle', async () => {
		const field = await openLogin();
		await fireEvent.input(field, { target: { value: 'alice' } });
		await logIn(field, '@alice.nagi.nexus');
		expect(field.value).toBe('alice');
		expect(authorizeBody).toMatchObject({ username: 'alice.nagi.nexus' });
	});

	it('accepts a handle on another domain', async () => {
		const field = await openLogin();
		await logIn(field, 'alice.example.com');
		expect(screen.queryByText('.nagi.nexus')).toBeNull();
		expect(authorizeBody).toMatchObject({ username: 'alice.example.com' });
	});
});
