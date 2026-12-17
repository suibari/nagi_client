<script lang="ts">
	import { untrack } from 'svelte';
	import { navigate, routes, getCurrentPath, getFullUrl } from '../lib/router.svelte';
	import { api } from '../lib/api';
	import { resendVerification } from '../lib/auth.svelte';
	import { _ } from '../lib/i18n';
	import { ensureRequestUri, getRequestUriFromUrl } from '../lib/oauth';
	import {
		clearRegistrationState,
		createRegistrationFlow,
		restoreRegistrationFlow,
	} from '../lib/registration';
	import type { RegistrationFlow, RegistrationMode } from '../lib/registration';
	import { performPasskeyRegistration } from '../lib/flows/perform-passkey-registration';
	import { unsafeAsEmail } from '../lib/types/branded';
	import { isOk } from '../lib/types/result';
	import HandleInput from '../components/HandleInput.svelte';
	import { NAGI_LOGIN_URL, NAGI_ORIGIN } from './links';
	import { isHandleName, registrationErrorKey } from './registration-errors';

	const passkeySupported = typeof window.PublicKeyCredential === 'function';
	const mode: RegistrationMode = $derived(
		!passkeySupported || getCurrentPath().includes('register-password') ? 'password' : 'passkey',
	);

	let flow = $state<RegistrationFlow | null>(null);
	let domains = $state<string[]>([]);
	let inviteCodeRequired = $state(false);
	let loadFailed = $state(false);
	let expired = $state(false);
	let confirmPassword = $state('');
	let code = $state('');
	let errorKey = $state<string | null>(null);
	let resend = $state<'idle' | 'sending' | 'sent'>('idle');
	let passwordLinkSent = $state(false);

	const step = $derived(flow?.state.step);
	const credential = $derived(flow?.account?.appPassword ?? flow?.info.password);
	// パスキーを作らずにメールの確認へ進んだ状態。開き直しても、登録の記録から同じ判断になる。
	const settingPasswordByEmail = $derived(
		flow?.state.mode === 'passkey' && !flow.account?.appPassword,
	);
	const busy = $derived(flow?.state.submitting ?? false);
	const shownErrorKey = $derived(
		errorKey ?? (flow?.state.error ? registrationErrorKey(flow.state.error) : null),
	);
	const handleName = $derived(flow?.info.handle.trim().toLowerCase() ?? '');
	const fullHandle = $derived(
		flow?.account?.handle ?? (domains[0] ? `${handleName}.${domains[0]}` : handleName),
	);

	$effect(() => {
		const current = mode;
		untrack(() => void open(current));
	});

	async function open(next: RegistrationMode) {
		errorKey = null;
		const previous = flow;
		try {
			if (!(await ensureRequestUri())) return;
			const server = await api.describeServer();
			domains = server.availableUserDomains.map((domain) => domain.replace(/^\./, ''));
			inviteCodeRequired = server.inviteCodeRequired;
			const restored = restoreRegistrationFlow();
			const opened =
				restored?.state.mode === next
					? restored
					: createRegistrationFlow(next, window.location.hostname);
			if (previous && opened !== restored) {
				opened.info.handle = previous.info.handle;
				opened.info.email = previous.info.email;
				opened.info.inviteCode = previous.info.inviteCode;
			}
			opened.setSelectedDomain(domains[0] ?? window.location.hostname);
			flow = opened;
		} catch (error) {
			console.error('Failed to open registration', error);
			loadFailed = true;
		}
	}

	$effect(() => {
		const current = flow;
		const handle = handleName;
		if (!current || current.state.step !== 'info') return;
		untrack(() => {
			current.state.handleAvailable = null;
			current.state.handleReason = null;
		});
		if (!isHandleName(handle)) return;
		const timer = setTimeout(() => void current.checkHandleAvailability(handle), 400);
		return () => clearTimeout(timer);
	});

	// メールのリンクで確認した場合も、この画面から先へ進める。
	$effect(() => {
		const current = flow;
		if (step !== 'verify' || !current?.account || code.trim()) return;
		const { did } = current.account;
		const canResume = Boolean(credential);
		const timer = setInterval(() => {
			if (canResume) void current.checkAndAdvanceIfVerified();
			else void advanceWithoutCredential(did);
		}, 3000);
		return () => clearInterval(timer);
	});

	// 画面を開き直すとパスワードは残らない。確認だけを見て、その先は finish に任せる。
	async function advanceWithoutCredential(did: string) {
		try {
			const { verified } = await api.checkChannelVerified(did, 'email');
			if (verified && flow?.state.step === 'verify') flow.state.step = 'redirect-to-dashboard';
		} catch {
			// 次の確認で取り直す。
		}
	}

	function startOver() {
		clearRegistrationState();
		flow = null;
		code = '';
		confirmPassword = '';
		resend = 'idle';
		passwordLinkSent = false;
		finishing = false;
		void open(mode);
	}

	let finishing = false;
	$effect(() => {
		if (step !== 'redirect-to-dashboard' || finishing) return;
		finishing = true;
		untrack(() => void (settingPasswordByEmail ? sendPasswordLink() : returnToNagi()));
	});

	function invalidInput(current: RegistrationFlow): string | null {
		const { info } = current;
		if (!handleName) return 'nagi.errors.handleRequired';
		if (!isHandleName(handleName)) return 'nagi.errors.handleFormat';
		if (!info.email.trim()) return 'nagi.errors.emailRequired';
		if (mode === 'password') {
			if ((info.password ?? '').length < 8) return 'nagi.errors.passwordLength';
			if (info.password !== confirmPassword) return 'nagi.errors.passwordMismatch';
		}
		if (inviteCodeRequired && !info.inviteCode?.trim()) return 'nagi.errors.inviteRequired';
		return null;
	}

	async function createAccount(event: SubmitEvent) {
		event.preventDefault();
		if (!flow || busy) return;
		flow.clearError();
		errorKey = invalidInput(flow);
		if (errorKey) return;
		flow.info.handle = handleName;
		await (mode === 'passkey' ? flow.createPasskeyAccount() : flow.createPasswordAccount());
	}

	async function createPasskey() {
		const current = flow;
		const account = current?.account;
		if (!current || !account?.setupToken || busy) return;
		const { did, setupToken } = account;
		current.setSubmitting(true);
		current.clearError();
		errorKey = null;
		try {
			const result = await performPasskeyRegistration({
				startRegistration: () => api.startPasskeyRegistrationForSetup(did, setupToken),
				completeSetup: (credential) => api.completePasskeySetup(did, setupToken, credential),
			});
			// 同時に作られるアプリパスワードは、登録を終える照合にだけ使い、利用者には見せない。
			current.setPasskeyComplete(result.appPassword, result.appPasswordName);
			current.proceedFromAppPassword();
		} catch (error) {
			console.error('Passkey registration failed', error);
			errorKey = 'nagi.errors.passkeyCancelled';
		} finally {
			current.setSubmitting(false);
		}
	}

	// メールを確認するまで、サーバーは再設定のメールを送らない。先に確認コードを済ませる。
	function continueWithoutPasskey() {
		errorKey = null;
		flow?.clearError();
		flow?.proceedFromAppPassword();
	}

	async function sendPasswordLink() {
		if (!flow) return;
		errorKey = null;
		try {
			await api.requestPasskeyRecovery(unsafeAsEmail(flow.info.email.trim()));
			clearRegistrationState();
			passwordLinkSent = true;
		} catch (error) {
			errorKey = registrationErrorKey(error);
		}
	}

	async function verify(event: SubmitEvent) {
		event.preventDefault();
		if (!flow || busy || !code.trim()) return;
		errorKey = null;
		resend = 'idle';
		await flow.verifyAccount(code);
	}

	async function resendCode() {
		if (!flow?.account || resend === 'sending') return;
		resend = 'sending';
		errorKey = null;
		flow.clearError();
		const result = await resendVerification(flow.account.did);
		if (isOk(result)) resend = 'sent';
		else {
			resend = 'idle';
			errorKey = registrationErrorKey(result.error);
		}
	}

	async function returnToNagi() {
		const requestUri = getRequestUriFromUrl();
		const account = flow?.account;
		if (!requestUri || !account) {
			expired = true;
			return;
		}
		if (!credential) {
			clearRegistrationState();
			navigate(routes.oauthLogin, { params: { request_uri: requestUri } });
			return;
		}
		try {
			const response = await fetch('/oauth/register/complete', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
				body: JSON.stringify({
					request_uri: requestUri,
					did: account.did,
					app_password: credential,
				}),
			});
			const data = await response.json();
			if (response.ok && data.redirect_uri) {
				window.location.href = data.redirect_uri;
				return;
			}
			console.error('OAuth registration was not completed', data.error);
			// 途中で開き直した登録は別の認可要求に結び付いている。作ったアカウントでログインすれば続けられる。
			if (data.error === 'login_required') {
				navigate(routes.oauthLogin, { params: { request_uri: requestUri } });
				return;
			}
		} catch (error) {
			console.error('OAuth registration completion failed', error);
		}
		expired = true;
	}

	async function cancel() {
		try {
			const response = await fetch('/oauth/authorize/deny', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
				body: JSON.stringify({ request_uri: getRequestUriFromUrl() }),
			});
			const data = await response.json();
			if (response.ok && data.redirect_uri) {
				window.location.href = data.redirect_uri;
				return;
			}
		} catch (error) {
			console.error('Failed to cancel registration', error);
		}
		window.location.href = NAGI_LOGIN_URL;
	}

	function switchMode(event: MouseEvent, next: RegistrationMode) {
		event.preventDefault();
		const request_uri = getRequestUriFromUrl() ?? undefined;
		navigate(next === 'password' ? routes.oauthRegisterPassword : routes.oauthRegister, {
			params: { request_uri },
			replace: true,
		});
	}

	function modeUrl(next: RegistrationMode): string {
		const path = getFullUrl(
			next === 'password' ? routes.oauthRegisterPassword : routes.oauthRegister,
		);
		return `${path}?request_uri=${encodeURIComponent(getRequestUriFromUrl() ?? '')}`;
	}
</script>

<div class="nagi-card">
	{#if loadFailed}
		<h1>{$_('oauth.error.title')}</h1>
		<p role="alert">{$_('nagi.register.loadFailed')}</p>
		<a class="nagi-button" href={NAGI_LOGIN_URL}>{$_('nagi.register.backToNagi')}</a>
	{:else if expired}
		<h1>{$_('nagi.expired.title')}</h1>
		<p>{$_('nagi.expired.body', { values: { handle: fullHandle } })}</p>
		<a class="nagi-button" href={NAGI_LOGIN_URL}>{$_('nagi.expired.action')}</a>
	{:else if !flow}
		<div class="loading"></div>
	{:else if step === 'info'}
		<h1>{$_('nagi.register.title')}</h1>
		<p class="nagi-lead">{$_('nagi.register.lead')}</p>
		<form onsubmit={createAccount} novalidate>
			<div class="nagi-field">
				<label for="handle">{$_('nagi.register.handleLabel')}</label>
				<HandleInput
					value={flow.info.handle}
					{domains}
					selectedDomain={domains[0] ?? ''}
					placeholder={$_('nagi.register.handlePlaceholder')}
					autocomplete="username"
					disabled={busy}
					onInput={(value) => {
						if (flow) flow.info.handle = value;
					}}
					onDomainChange={() => {}}
				/>
				<p class="nagi-note" aria-live="polite">
					{#if !handleName}
						{$_('nagi.register.handleHint')}
					{:else if !isHandleName(handleName)}
						{$_('nagi.errors.handleFormat')}
					{:else if flow.state.checkingHandle}
						{$_('nagi.register.handleChecking')}
					{:else if flow.state.handleAvailable === false}
						<span class="nagi-problem">{$_('nagi.register.handleUnavailable')}</span>
					{:else}
						{$_(
							flow.state.handleAvailable
								? 'nagi.register.handleAvailable'
								: 'nagi.register.handlePreview',
							{ values: { handle: fullHandle } },
						)}
					{/if}
				</p>
			</div>
			<div class="nagi-field">
				<label for="email">{$_('nagi.register.emailLabel')}</label>
				<input
					id="email"
					type="email"
					autocomplete="email"
					bind:value={flow.info.email}
					disabled={busy}
					aria-describedby="email-hint"
				/>
				<p class="nagi-note" id="email-hint">{$_('nagi.register.emailHint')}</p>
			</div>
			{#if mode === 'password'}
				<div class="nagi-field">
					<label for="password">{$_('nagi.register.passwordLabel')}</label>
					<input
						id="password"
						type="password"
						autocomplete="new-password"
						bind:value={flow.info.password}
						disabled={busy}
						aria-describedby="password-hint"
					/>
					<p class="nagi-note" id="password-hint">{$_('nagi.register.passwordHint')}</p>
				</div>
				<div class="nagi-field">
					<label for="password-again">{$_('nagi.register.passwordAgainLabel')}</label>
					<input
						id="password-again"
						type="password"
						autocomplete="new-password"
						bind:value={confirmPassword}
						disabled={busy}
					/>
				</div>
			{/if}
			{#if inviteCodeRequired}
				<div class="nagi-field">
					<label for="invite-code">{$_('nagi.register.inviteLabel')}</label>
					<input id="invite-code" type="text" bind:value={flow.info.inviteCode} disabled={busy} />
				</div>
			{/if}
			{@render problem()}
			<div class="nagi-actions">
				<button type="submit" disabled={busy || flow.state.handleAvailable === false}>
					{#if busy}
						{$_('nagi.register.creating')}
					{:else}
						{$_(
							mode === 'passkey' ? 'nagi.register.submitPasskey' : 'nagi.register.submitPassword',
						)}
					{/if}
				</button>
				{#if mode === 'passkey'}
					<p class="nagi-note">{$_('nagi.register.submitPasskeyHint')}</p>
					<a
						class="nagi-alternative"
						href={modeUrl('password')}
						onclick={(event) => switchMode(event, 'password')}>{$_('nagi.register.usePassword')}</a
					>
				{:else if passkeySupported}
					<a
						class="nagi-alternative"
						href={modeUrl('passkey')}
						onclick={(event) => switchMode(event, 'passkey')}>{$_('nagi.register.usePasskey')}</a
					>
				{:else}
					<p class="nagi-note">{$_('nagi.register.passkeyUnsupported')}</p>
				{/if}
			</div>
		</form>
		<p class="nagi-note nagi-legal">
			{$_('nagi.register.agreeBefore')}<a
				href={`${NAGI_ORIGIN}/terms`}
				target="_blank"
				rel="noopener">{$_('nagi.register.terms')}</a
			>{$_('nagi.register.agreeSeparator')}<a
				href={`${NAGI_ORIGIN}/privacy`}
				target="_blank"
				rel="noopener">{$_('nagi.register.privacy')}</a
			>{$_('nagi.register.agreeAfter')}
		</p>
		<button type="button" class="link nagi-cancel" onclick={cancel} disabled={busy}
			>{$_('nagi.register.cancel')}</button
		>
	{:else if step === 'passkey'}
		<h1>{$_('nagi.passkey.title')}</h1>
		<p class="nagi-lead">{$_('nagi.passkey.lead', { values: { handle: fullHandle } })}</p>
		{@render problem()}
		<button type="button" onclick={createPasskey} disabled={busy}>
			{$_(busy ? 'nagi.passkey.creating' : 'nagi.passkey.create')}
		</button>
		<p class="nagi-note">{$_('nagi.passkey.fallback')}</p>
		<button type="button" class="link nagi-cancel" onclick={continueWithoutPasskey} disabled={busy}
			>{$_('nagi.passkey.fallbackAction')}</button
		>
		<button type="button" class="link nagi-cancel" onclick={startOver} disabled={busy}
			>{$_('nagi.register.startOver')}</button
		>
	{:else if step === 'verify'}
		<h1>{$_('nagi.verify.title')}</h1>
		<p class="nagi-lead">
			{$_('nagi.verify.lead', { values: { email: flow.info.email.trim() } })}
		</p>
		<form onsubmit={verify} novalidate>
			<div class="nagi-field">
				<label for="verification-code">{$_('nagi.verify.codeLabel')}</label>
				<input
					id="verification-code"
					type="text"
					autocomplete="one-time-code"
					autocapitalize="none"
					spellcheck="false"
					bind:value={code}
					disabled={busy}
					aria-describedby="code-hint"
				/>
				<p class="nagi-note" id="code-hint">{$_('nagi.verify.codeHint')}</p>
			</div>
			{@render problem()}
			{#if resend === 'sent'}<p class="nagi-note" role="status">{$_('nagi.verify.resent')}</p>{/if}
			<button type="submit" disabled={busy || !code.trim()}>
				{$_(busy ? 'nagi.verify.submitting' : 'nagi.verify.submit')}
			</button>
		</form>
		<button
			type="button"
			class="link nagi-cancel"
			onclick={resendCode}
			disabled={busy || resend === 'sending'}
			>{$_(resend === 'sending' ? 'nagi.verify.resending' : 'nagi.verify.resend')}</button
		>
		<button type="button" class="link nagi-cancel" onclick={startOver} disabled={busy}
			>{$_('nagi.register.startOver')}</button
		>
	{:else if passwordLinkSent}
		<h1>{$_('nagi.passkey.fallbackTitle')}</h1>
		<p role="status">{$_('nagi.passkey.fallbackSent', { values: { handle: fullHandle } })}</p>
		<a class="nagi-button" href={NAGI_LOGIN_URL}>{$_('nagi.register.backToNagi')}</a>
	{:else if settingPasswordByEmail && shownErrorKey}
		{@render problem()}
		<button type="button" onclick={sendPasswordLink}>{$_('nagi.passkey.fallbackAction')}</button>
	{:else}
		<p class="nagi-lead" role="status">{$_('nagi.register.returning')}</p>
	{/if}
</div>

{#snippet problem()}
	{#if shownErrorKey}<p class="nagi-problem" role="alert">{$_(shownErrorKey)}</p>{/if}
{/snippet}
