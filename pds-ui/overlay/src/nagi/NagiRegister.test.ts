import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initI18n } from '../lib/i18n';
import NagiRegister from './NagiRegister.svelte';

let inviteCodeRequired = false;
let providers: { provider: string; name: string; icon: string }[] = [];
let requests: { url: string; body: Record<string, unknown> }[] = [];
let completeResponse: () => Response = () => json({ error: 'InvalidEmail', message: 'bad' }, 400);

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});

async function open(path: string) {
	window.location.pathname = `/app/oauth/${path}`;
	window.location.search = '?request_uri=urn%3Atest';
	window.location.hostname = 'pds.test';
	render(NagiRegister);
	await waitFor(() => expect(screen.getByLabelText('メールアドレス')).toBeInTheDocument());
}

beforeEach(async () => {
	localStorage.clear();
	localStorage.setItem('tranquil-pds-locale', 'ja');
	await initI18n();
	inviteCodeRequired = false;
	providers = [];
	requests = [];
	sessionStorage.clear();
	completeResponse = () => json({ error: 'InvalidEmail', message: 'bad' }, 400);
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, request?: RequestInit) => {
			const url = String(input);
			if (url.includes('describeServer')) {
				return json({ availableUserDomains: ['.nagi.nexus'], inviteCodeRequired });
			}
			if (url.includes('/oauth/sso/providers')) return json({ providers });
			if (url.includes('check-handle-available')) return json({ available: true });
			requests.push({ url, body: JSON.parse(String(request?.body ?? '{}')) });
			if (url === '/oauth/register/complete') return completeResponse();
			if (url.includes('confirmSignup')) {
				return json({ accessJwt: 'access', refreshJwt: 'refresh' });
			}
			return json({ error: 'InvalidEmail', message: 'bad' }, 400);
		}),
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('AUTH-14 registration form', () => {
	it('offers a passkey first and asks only for a handle and an email', async () => {
		vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
		await open('register');
		expect(screen.getByRole('button', { name: 'パスキーで登録' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'パスワードで登録する' })).toBeInTheDocument();
		expect(screen.getAllByRole('textbox')).toHaveLength(2);
		expect(document.querySelector('input[type=password], input[type=radio], select')).toBeNull();
	});

	it('starts with a password where passkeys are not supported', async () => {
		vi.stubGlobal('PublicKeyCredential', undefined);
		await open('register');
		expect(screen.getByRole('button', { name: 'パスワードで登録' })).toBeInTheDocument();
		expect(screen.queryByText('パスキーで登録する')).toBeNull();
	});

	it('asks for an invite code only when the server needs one', async () => {
		inviteCodeRequired = true;
		await open('register');
		expect(screen.getByLabelText('招待コード')).toBeInTheDocument();
	});

	it('explains input problems before creating anything', async () => {
		vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
		await open('register');
		await fireEvent.click(screen.getByRole('button', { name: 'パスキーで登録' }));
		expect(screen.getByRole('alert')).toHaveTextContent('ハンドルを入力してください。');
		expect(requests).toEqual([]);
	});

	it('keeps the form and explains a rejected email', async () => {
		vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
		await open('register');
		await fireEvent.input(screen.getByLabelText('ハンドル'), { target: { value: 'Alice' } });
		await fireEvent.input(screen.getByLabelText('メールアドレス'), { target: { value: 'a@b' } });
		await fireEvent.click(screen.getByRole('button', { name: 'パスキーで登録' }));
		await waitFor(() =>
			expect(screen.getByRole('alert')).toHaveTextContent('メールアドレスを確かめてください。'),
		);
		expect(requests[0].body).toMatchObject({ handle: 'alice.nagi.nexus', email: 'a@b' });
	});

	it('AUTH-15 adds the enabled services without removing the other ways', async () => {
		vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
		providers = [
			{ provider: 'gitlab', name: 'GitLab', icon: 'gitlab' },
			{ provider: 'github', name: 'GitHub', icon: 'github' },
			{ provider: 'google', name: 'Google', icon: 'google' },
		];
		await open('register');
		expect(screen.getByRole('button', { name: 'GitHubで続ける' }).closest('details')).toBeNull();
		expect(screen.getByText('ほかの方法（GitLab）').closest('details')).not.toHaveAttribute('open');
		expect(screen.queryByText(/下のボタンから作成できます/)).toBeNull();
		expect(screen.getByRole('button', { name: 'パスキーで登録' })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: 'Googleで続ける' }));
		await waitFor(() => expect(requests).toHaveLength(1));
		expect(requests[0]).toMatchObject({
			url: '/oauth/sso/initiate',
			body: { provider: 'google', action: 'login', request_uri: 'urn:test' },
		});
	});

	it('AUTH-16 keeps only the name when a whole handle is pasted', async () => {
		await open('register');
		const field = screen.getByLabelText('ハンドル') as HTMLInputElement;
		await fireEvent.input(field, { target: { value: 'alice' } });
		await fireEvent.input(field, { target: { value: '@alice.nagi.nexus' } });
		expect(field.value).toBe('alice');
		expect(screen.getByText('.nagi.nexus')).toBeInTheDocument();
	});

	it('AUTH-15 shows no divider when no service is enabled', async () => {
		await open('register');
		expect(document.querySelector('.nagi-sso')).toBeNull();
	});
});

function finishedPasskeySignUp() {
	localStorage.setItem(
		'tranquil_registration_state',
		JSON.stringify({
			version: 1,
			startedAt: new Date().toISOString(),
			mode: 'passkey',
			step: 'verify',
			pdsHostname: 'pds.test',
			info: { handle: 'alice', email: 'a@b', didType: 'plc', verificationChannel: 'email' },
			externalDidWeb: { keyMode: 'reserved' },
			account: { did: 'did:plc:alice', handle: 'alice.nagi.nexus', appPassword: 'app-pass' },
			session: null,
		}),
	);
}

async function finish() {
	vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
	window.location.pathname = '/app/oauth/register';
	window.location.search = '?request_uri=urn%3Atest';
	window.location.hostname = 'pds.test';
	render(NagiRegister);
	const code = await screen.findByLabelText('確認コード');
	await fireEvent.input(code, { target: { value: '123456' } });
	await fireEvent.submit(code.closest('form')!);
	await waitFor(() =>
		expect(requests.some(({ url }) => url === '/oauth/register/complete')).toBe(true),
	);
}

describe('AUTH-17 signing up from the login screen', () => {
	it('sends someone whose request began as a login back to log in', async () => {
		const pushState = vi.spyOn(window.history, 'pushState');
		completeResponse = () =>
			json(
				{
					error: 'invalid_request',
					error_description: 'This endpoint is only for registration flows.',
				},
				400,
			);
		finishedPasskeySignUp();
		await finish();
		await waitFor(() =>
			expect(pushState).toHaveBeenCalledWith(null, '', '/app/oauth/login?request_uri=urn%3Atest'),
		);
		expect(JSON.parse(sessionStorage.getItem('nagi_registered') ?? '{}')).toEqual({
			requestUri: 'urn:test',
			handle: 'alice.nagi.nexus',
		});
		expect(screen.queryByText('アカウントはできています')).toBeNull();
	});

	it('still explains an expired request', async () => {
		completeResponse = () =>
			json(
				{ error: 'invalid_request', error_description: 'Authorization request has expired.' },
				400,
			);
		finishedPasskeySignUp();
		await finish();
		await waitFor(() => expect(screen.getByText('アカウントはできています')).toBeInTheDocument());
		expect(sessionStorage.getItem('nagi_registered')).toBeNull();
	});
});

describe('AUTH-18 going to the login screen from sign-up', () => {
	it('links to the login screen with the same request, above the form', async () => {
		await open('register');
		const login = screen.getByRole('link', { name: '既存のアカウントでログインする' });
		expect(login).toHaveAttribute('href', '/app/oauth/login?request_uri=urn%3Atest');
		expect(
			screen.getByText('すでにアカウントをお持ちの方は、下のリンクからログインできます。'),
		).toBeInTheDocument();
		expect(
			login.compareDocumentPosition(screen.getByLabelText('ハンドル')) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});
});

describe('AUTH-19 when the code does not arrive', () => {
	it('suggests the spam folder, resending and the contact under the code field', async () => {
		vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
		finishedPasskeySignUp();
		window.location.pathname = '/app/oauth/register';
		window.location.search = '?request_uri=urn%3Atest';
		window.location.hostname = 'pds.test';
		render(NagiRegister);
		await screen.findByLabelText('確認コード');
		expect(screen.getByText(/迷惑メールのフォルダもご確認ください/)).toBeInTheDocument();
	});
});
