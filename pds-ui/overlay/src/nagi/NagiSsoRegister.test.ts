import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initI18n } from '../lib/i18n';
import NagiOAuthError from './NagiOAuthError.svelte';
import NagiSsoRegister from './NagiSsoRegister.svelte';

let pending: Record<string, unknown> | null;
let requestExpired: boolean;
let completed: Record<string, unknown>[];
let reply: { body: unknown; status: number };

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' },
	});

async function open(ready = 'Nagiのアカウントを作る') {
	window.location.pathname = '/app/oauth/sso-register';
	window.location.search = '?token=t1';
	render(NagiSsoRegister);
	await waitFor(() => expect(screen.getByRole('heading')).toHaveTextContent(ready));
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: '登録する' }));
const type = (label: string, value: string) =>
	fireEvent.input(screen.getByLabelText(label), { target: { value } });

beforeEach(async () => {
	localStorage.clear();
	sessionStorage.clear();
	localStorage.setItem('tranquil-pds-locale', 'ja');
	await initI18n();
	pending = {
		request_uri: 'urn:test',
		provider: 'google',
		provider_username: 'Yamada Taro',
		provider_email: 'Taro@Example.com',
		provider_email_verified: true,
	};
	requestExpired = false;
	completed = [];
	reply = { body: { did: 'did:plc:a', handle: 'alice.nagi.nexus' }, status: 200 };
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL, request?: RequestInit) => {
			const url = String(input);
			if (url.includes('describeServer')) {
				return json({ availableUserDomains: ['.nagi.nexus'], inviteCodeRequired: false });
			}
			if (url.includes('pending-registration')) {
				return pending ? json(pending) : json({ error: 'SsoSessionExpired' }, 400);
			}
			if (url.includes('check-handle-available')) return json({ available: true });
			if (url.includes('/oauth/authorize?')) return json({}, requestExpired ? 400 : 200);
			if (url.includes('complete-registration')) {
				completed.push(JSON.parse(String(request?.body)));
				return json(reply.body, reply.status);
			}
			return json({ verified: false });
		}),
	);
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe('AUTH-15 sign-up after an external service', () => {
	it('asks for a handle and an email without suggesting the name from the service', async () => {
		await open();
		expect(screen.getByLabelText('ハンドル')).toHaveValue('');
		expect(screen.getByLabelText('メールアドレス')).toHaveValue('Taro@Example.com');
		expect(screen.getAllByRole('textbox')).toHaveLength(2);
		expect(document.querySelector('input[type=radio], select')).toBeNull();
		expect(document.body.textContent).not.toContain('Yamada Taro');
		const login = screen.getByRole('link', { name: '既存のアカウントでログインする' });
		expect(login).toHaveAttribute('href', '/app/oauth/login?request_uri=urn%3Atest');
		// AUTH-18：登録画面と同じく、入力欄より前に置く。
		expect(
			login.compareDocumentPosition(screen.getByLabelText('ハンドル')) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
	});

	it('skips the code when the verified email is kept as it is', async () => {
		await open();
		await type('ハンドル', 'Alice');
		await submit();
		await waitFor(() => expect(completed).toHaveLength(1));
		expect(completed[0]).toMatchObject({
			token: 't1',
			handle: 'alice.nagi.nexus',
			email: 'Taro@Example.com',
			verification_channel: 'email',
		});
		await waitFor(() => expect(screen.getByRole('status')).toBeInTheDocument());
		expect(screen.queryByLabelText('確認コード')).toBeNull();
	});

	it('asks for a code after another email, and again after a reload', async () => {
		await open();
		expect(screen.getByText(/確認コードは不要です/)).toBeInTheDocument();
		await type('ハンドル', 'alice');
		await type('メールアドレス', 'other@example.com');
		expect(screen.getByText(/確認コードをお送りします/)).toBeInTheDocument();
		await submit();
		await waitFor(() => expect(screen.getByLabelText('確認コード')).toBeInTheDocument());
		cleanup();
		pending = null;
		await open('メールを確認する');
		expect(screen.getByLabelText('確認コード')).toBeInTheDocument();
	});

	it('does not create an account once the request has expired', async () => {
		await open();
		requestExpired = true;
		await type('ハンドル', 'alice');
		await submit();
		await waitFor(() =>
			expect(screen.getByRole('heading')).toHaveTextContent(
				'時間がたったため、続けられませんでした',
			),
		);
		expect(completed).toEqual([]);
	});

	it('keeps the form and explains a taken handle', async () => {
		reply = { body: { error: 'HandleNotAvailable', message: 'Handle not available' }, status: 400 };
		await open();
		await type('ハンドル', 'alice');
		await submit();
		await waitFor(() =>
			expect(screen.getByRole('alert')).toHaveTextContent('このハンドルは使われています'),
		);
		expect(screen.getByLabelText('ハンドル')).toHaveValue('alice');
	});

	it('explains a cancelled check and leads back to the screen it started from', () => {
		sessionStorage.setItem('nagi_sso_attempt', '/app/oauth/register?request_uri=urn%3Atest');
		window.location.search = '?error=access_denied%3A%20no';
		render(NagiOAuthError);
		expect(screen.getByRole('heading')).toHaveTextContent('取り消しました');
		expect(screen.getByRole('link', { name: '方法を選び直す' })).toHaveAttribute(
			'href',
			'/app/oauth/register?request_uri=urn%3Atest',
		);
	});
});
