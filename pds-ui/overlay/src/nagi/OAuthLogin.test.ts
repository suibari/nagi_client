import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initI18n } from '../lib/i18n';
import OAuthLogin from '../routes/OAuthLogin.svelte';

let authorizeBody: Record<string, unknown> | null = null;
let providers: { provider: string; name: string; icon: string }[] = [];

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
	providers = [];
	sessionStorage.clear();
	window.location.pathname = '/app/oauth/login';
	window.location.search = '?request_uri=urn%3Atest';
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, request?: RequestInit) => {
			const url = String(input);
			if (url.includes('describeServer')) {
				return json({ availableUserDomains: ['.nagi.nexus'], inviteCodeRequired: false });
			}
			if (url.includes('/oauth/sso/providers')) return json({ providers });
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
	await waitFor(() =>
		expect(
			screen.getByText('ハンドルをまるごと入力してください。例：yourname.nagi.nexus'),
		).toBeInTheDocument(),
	);
	return screen.getByLabelText('ハンドル') as HTMLInputElement;
}

async function logIn(field: HTMLInputElement, value: string) {
	await fireEvent.input(field, { target: { value } });
	await fireEvent.input(document.getElementById('password')!, { target: { value: 'secret' } });
	await fireEvent.submit(field.closest('form')!);
	await waitFor(() => expect(authorizeBody).not.toBeNull());
}

describe('AUTH-16 login handle field', () => {
	it('asks for the full handle with an example', async () => {
		const field = await openLogin();
		expect(field).toHaveAttribute('placeholder', 'yourname.nagi.nexus');
		expect(screen.queryByText('.nagi.nexus')).toBeNull();
	});

	it('accepts a pasted full handle as it is', async () => {
		const field = await openLogin();
		await logIn(field, '@alice.nagi.nexus');
		expect(field.value).toBe('@alice.nagi.nexus');
		expect(authorizeBody).toMatchObject({ username: 'alice.nagi.nexus' });
	});

	it('accepts a handle on another domain', async () => {
		const field = await openLogin();
		await logIn(field, 'alice.example.com');
		expect(authorizeBody).toMatchObject({ username: 'alice.example.com' });
	});

	it('adds the domain when only the name is entered', async () => {
		const field = await openLogin();
		await logIn(field, 'Alice');
		expect(field.value).toBe('Alice');
		expect(authorizeBody).toMatchObject({ username: 'alice.nagi.nexus' });
	});
});

describe('AUTH-17 link to sign up', () => {
	it('links to the sign-up screen of the same request', async () => {
		await openLogin();
		const link = screen.getByRole('link', { name: 'アカウントを作成する' });
		expect(link).toHaveAttribute('href', '/app/oauth/register?request_uri=urn%3Atest');
		expect(
			screen.getByText(
				'アカウントをお持ちでない方は、下のリンクから、パスキーかパスワードでの登録に進めます。',
			),
		).toBeInTheDocument();
		expect(screen.queryByText(/外部サービスのボタンからも/)).toBeNull();
		expect(screen.queryByText(/すぐ/)).toBeNull();
	});

	it('mentions the services when they are enabled', async () => {
		providers = [{ provider: 'google', name: 'Google', icon: 'google' }];
		await openLogin();
		const lead = screen.getByText(/パスキーかパスワードでの登録に進めます/);
		expect(lead).toHaveTextContent('外部サービスのボタンからも始められます。');
		const link = screen.getByRole('link', { name: 'アカウントを作成する' });
		const button = screen.getByRole('button', { name: 'Googleで続ける' });
		expect(link.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('welcomes someone who has just signed up', async () => {
		sessionStorage.setItem(
			'nagi_registered',
			JSON.stringify({ requestUri: 'urn:test', handle: 'alice.nagi.nexus' }),
		);
		const field = await openLogin();
		expect(field.value).toBe('alice.nagi.nexus');
		expect(
			screen.getByText(
				'アカウントができました。続けるには、作ったパスキーかパスワードでログインしてください。',
			),
		).toBeInTheDocument();
		expect(screen.queryByRole('link', { name: 'アカウントを作成する' })).toBeNull();
	});

	it('ignores a note for another request', async () => {
		sessionStorage.setItem(
			'nagi_registered',
			JSON.stringify({ requestUri: 'urn:other', handle: 'alice.nagi.nexus' }),
		);
		const field = await openLogin();
		expect(field.value).toBe('');
		expect(screen.getByRole('link', { name: 'アカウントを作成する' })).toBeInTheDocument();
	});
});
