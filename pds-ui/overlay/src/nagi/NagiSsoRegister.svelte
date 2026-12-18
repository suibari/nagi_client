<script lang="ts">
	import { onMount } from 'svelte';
	import { navigate, routes, getFullUrl } from '../lib/router.svelte';
	import { api } from '../lib/api';
	import { _ } from '../lib/i18n';
	import { unsafeAsDid, type Did } from '../lib/types/branded';
	import HandleField from './HandleField.svelte';
	import LegalNote from './LegalNote.svelte';
	import VerifyEmail from './VerifyEmail.svelte';
	import { NAGI_LOGIN_URL } from './links';
	import { isHandleName, registrationErrorKey } from './registration-errors';
	import { cancelRequest, isRequestExpired } from './request';
	import { providerName } from './sso';

	interface Pending {
		request_uri: string;
		provider: string;
		provider_email: string | null;
		provider_email_verified: boolean;
	}
	interface Created {
		token: string;
		requestUri: string;
		did: Did;
		email: string;
	}
	const CREATED_KEY = 'nagi_sso_created';
	const token = new URLSearchParams(window.location.search).get('token') ?? '';

	let view = $state<'loading' | 'info' | 'verify' | 'returning' | 'expired' | 'failed'>('loading');
	let pending = $state<Pending | null>(null);
	let created = $state<Created | null>(null);
	let domains = $state<string[]>([]);
	let inviteCodeRequired = $state(false);
	let handle = $state('');
	let email = $state('');
	let inviteCode = $state('');
	let code = $state('');
	let checking = $state(false);
	let available = $state<boolean | null>(null);
	let busy = $state(false);
	let errorKey = $state<string | null>(null);

	const service = $derived(providerName(pending?.provider ?? ''));
	const handleName = $derived(handle.trim().toLowerCase());
	const fullHandle = $derived(domains[0] ? `${handleName}.${domains[0]}` : handleName);
	const emailVerified = $derived(
		Boolean(pending?.provider_email_verified && pending.provider_email === email.trim()),
	);

	onMount(open);

	async function open() {
		created = restoreCreated();
		if (created) {
			view = 'verify';
			return;
		}
		try {
			const [response, server] = await Promise.all([
				fetch(`/oauth/sso/pending-registration?token=${encodeURIComponent(token)}`),
				api.describeServer(),
			]);
			if (!response.ok) {
				view = response.status < 500 && response.status !== 429 ? 'expired' : 'failed';
				return;
			}
			pending = (await response.json()) as Pending;
			email = pending.provider_email ?? '';
			domains = server.availableUserDomains.map((domain) => domain.replace(/^\./, ''));
			inviteCodeRequired = server.inviteCodeRequired;
			view = 'info';
		} catch (error) {
			console.error('Failed to open external sign-up', error);
			view = 'failed';
		}
	}

	function restoreCreated(): Created | null {
		try {
			const saved = JSON.parse(sessionStorage.getItem(CREATED_KEY) ?? 'null') as Created | null;
			return saved?.token === token ? { ...saved, did: unsafeAsDid(saved.did) } : null;
		} catch {
			return null;
		}
	}

	$effect(() => {
		const name = handleName;
		const domain = domains[0];
		available = null;
		checking = false;
		if (!isHandleName(name)) return;
		let current = true;
		const timer = setTimeout(async () => {
			checking = true;
			try {
				const query = new URLSearchParams({ handle: name, ...(domain && { domain }) });
				const response = await fetch(`/oauth/sso/check-handle-available?${query}`);
				const data = await response.json();
				if (current && response.ok) available = data.available === true;
			} catch {
				// 確かめられなくても、登録のときにサーバーが確かめる。
			} finally {
				if (current) checking = false;
			}
		}, 400);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	});

	function invalidInput(): string | null {
		if (!handleName) return 'nagi.errors.handleRequired';
		if (!isHandleName(handleName)) return 'nagi.errors.handleFormat';
		if (!email.trim()) return 'nagi.errors.emailRequired';
		if (inviteCodeRequired && !inviteCode.trim()) return 'nagi.errors.inviteRequired';
		return null;
	}

	async function createAccount(event: SubmitEvent) {
		event.preventDefault();
		if (!pending || busy) return;
		errorKey = invalidInput();
		if (errorKey) return;
		busy = true;
		try {
			// 期限が切れたまま進めると、Nagiに戻れないアカウントだけができる。
			if (await isRequestExpired(pending.request_uri)) {
				view = 'expired';
				return;
			}
			const response = await fetch('/oauth/sso/complete-registration', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
				body: JSON.stringify({
					token,
					handle: fullHandle,
					email: email.trim(),
					invite_code: inviteCode.trim() || null,
					verification_channel: 'email',
				}),
			});
			const data = await response.json();
			if (!response.ok) {
				if (data.error === 'SsoSessionExpired') view = 'expired';
				else {
					errorKey = registrationErrorKey(
						response.status === 429 ? 'too many' : (data.message ?? data.error ?? ''),
					);
				}
				return;
			}
			created = {
				token,
				requestUri: pending.request_uri,
				did: unsafeAsDid(data.did),
				email: email.trim(),
			};
			if (emailVerified) continueToConsent();
			else {
				sessionStorage.setItem(CREATED_KEY, JSON.stringify(created));
				view = 'verify';
			}
		} catch (error) {
			console.error('External sign-up failed', error);
			errorKey = 'nagi.errors.generic';
		} finally {
			busy = false;
		}
	}

	async function verify() {
		if (!created || busy) return;
		busy = true;
		errorKey = null;
		try {
			await api.confirmSignup(created.did, code.trim());
			continueToConsent();
		} catch (error) {
			errorKey = registrationErrorKey(error);
		} finally {
			busy = false;
		}
	}

	// メールのリンクで確認した場合も、この画面から先へ進める。
	$effect(() => {
		if (view !== 'verify' || !created) return;
		const { did } = created;
		const timer = setInterval(async () => {
			try {
				const { verified } = await api.checkChannelVerified(did, 'email');
				if (verified && view === 'verify') continueToConsent();
			} catch {
				// 次の確認で取り直す。
			}
		}, 3000);
		return () => clearInterval(timer);
	});

	function continueToConsent() {
		if (!created) return;
		view = 'returning';
		sessionStorage.removeItem(CREATED_KEY);
		navigate(routes.oauthConsent, { params: { request_uri: created.requestUri }, replace: true });
	}

	const loginUrl = $derived(
		`${getFullUrl(routes.oauthLogin)}?request_uri=${encodeURIComponent(pending?.request_uri ?? '')}`,
	);
</script>

<div class="nagi-card nagi-page">
	{#if view === 'loading'}
		<div class="loading"></div>
	{:else if view === 'failed'}
		<h1>{$_('oauth.error.title')}</h1>
		<p role="alert">{$_('nagi.register.loadFailed')}</p>
		<a class="nagi-button" href={NAGI_LOGIN_URL}>{$_('nagi.register.backToNagi')}</a>
	{:else if view === 'expired'}
		<h1>{$_('nagi.sso.expiredTitle')}</h1>
		<p>{$_('nagi.sso.expiredBody')}</p>
		<a class="nagi-button" href={NAGI_LOGIN_URL}>{$_('nagi.register.backToNagi')}</a>
	{:else if view === 'verify' && created}
		<VerifyEmail
			did={created.did}
			email={created.email}
			{busy}
			bind:code
			{errorKey}
			onVerify={verify}
			onResend={() => (errorKey = null)}
		/>
	{:else if view === 'info' && pending}
		<h1>{$_('nagi.register.title')}</h1>
		<p class="nagi-lead">{$_('nagi.sso.lead', { values: { provider: service } })}</p>
		<form onsubmit={createAccount} novalidate>
			<HandleField
				value={handle}
				{domains}
				name={handleName}
				{fullHandle}
				{checking}
				{available}
				disabled={busy}
				onInput={(value) => (handle = value)}
			/>
			<div class="nagi-field">
				<label for="email">{$_('nagi.register.emailLabel')}</label>
				<input
					id="email"
					type="email"
					autocomplete="email"
					bind:value={email}
					disabled={busy}
					aria-describedby="email-hint"
				/>
				<p class="nagi-note" id="email-hint" aria-live="polite">
					{emailVerified
						? $_('nagi.sso.emailVerified', { values: { provider: service } })
						: $_('nagi.register.emailHint')}
				</p>
			</div>
			{#if inviteCodeRequired}
				<div class="nagi-field">
					<label for="invite-code">{$_('nagi.register.inviteLabel')}</label>
					<input id="invite-code" type="text" bind:value={inviteCode} disabled={busy} />
				</div>
			{/if}
			{#if errorKey}<p class="nagi-problem" role="alert">{$_(errorKey)}</p>{/if}
			<button type="submit" disabled={busy || available === false}>
				{$_(busy ? 'nagi.register.creating' : 'nagi.sso.submit')}
			</button>
		</form>
		<p class="nagi-note">{$_('nagi.sso.private', { values: { provider: service } })}</p>
		<LegalNote />
		<p class="nagi-note">
			{$_('nagi.sso.haveAccount')}<a href={loginUrl}>{$_('nagi.sso.haveAccountAction')}</a>
		</p>
		<button
			type="button"
			class="link nagi-cancel"
			onclick={() => cancelRequest(pending?.request_uri ?? null)}
			disabled={busy}>{$_('nagi.register.cancel')}</button
		>
	{:else}
		<p class="nagi-lead" role="status">{$_('nagi.sso.continuing')}</p>
	{/if}
</div>
