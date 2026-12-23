<script lang="ts">
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { parseSignupCtaPageType, type SignupCtaPageType } from '$lib/analytics/signup-page-type';
	import { trackSignupEvent } from '$lib/analytics/umami';
	import Button from '$lib/components/Button.svelte';
	import {
		isAuthNavigationCancelled,
		oauthError,
		oauthReady,
		session,
		signIn,
		signUp,
	} from '$lib/oauth/session.svelte';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { authStartServer, serverForUrl } from '$lib/errors/failure-server';
	import { isNagiSignupOpen, signupHostUrl, type SignupHost } from '$lib/oauth/signup-hosts';
	import { m } from '$lib/i18n/i18n.svelte';
	import { getCrosspostEnabled, markCrosspostPending } from '$lib/crosspost/preferences';
	import HandleInput from '$lib/components/HandleInput.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import { onMount, tick } from 'svelte';

	type AuthAction = 'login' | SignupHost;

	const loginReason = $derived.by(() => {
		switch (page.state.loginReason) {
			case 'reaction':
				return m.loginToReact();
			case 'reply':
				return m.loginToReply();
			case 'quote':
				return m.loginToQuote();
			case 'share':
				return m.loginToShare();
			case 'compose':
				return m.loginToCompose();
		}
	});

	let ctaPageType: SignupCtaPageType | undefined;
	afterNavigate(({ type }) => {
		// history.state は再読み込みと履歴移動でも復元される。
		ctaPageType =
			type === 'goto' ? parseSignupCtaPageType(page.state.signupCtaPageType) : undefined;
	});

	let handle = $state('');
	let busy = $state<AuthAction | null>(null);
	let choosingSignupHost = $state(false);
	let openingSignupHosts = $state(false);
	let nagiSignupOpen = $state(false);
	let nagiSignupCheck: Promise<boolean> | undefined;
	let signupError = $state<ErrorText>('');
	let signupHeading = $state<HTMLHeadingElement>();
	let createAccountButton = $state<HTMLElement>();
	// standard.site は常に認可し、このスイッチは任意の Bluesky 連携（クロスポストとフィード閲覧）だけを扱う。
	let federateOptIn = $state(false);
	onMount(() => {
		// 前回クロスポストを有効にしていたら、スイッチの初期値も ON にして復元する。
		// enabled フラグはログアウトをまたいで残るので、うっかりログアウトや再ログインでも
		// 1 回のサインインで元の状態に戻せる。
		federateOptIn = getCrosspostEnabled();
		nagiSignupCheck = isNagiSignupOpen();
	});

	async function showSignupHosts(show: boolean) {
		if (openingSignupHosts) return;
		if (show && $oauthReady && !$session) {
			trackSignupEvent('signup_create_account_click', '/login', ctaPageType, 'create_account');
		}
		if (show) {
			// 選択肢を出したあとで並びが動かないよう、受付の確認を待ってから開く。
			openingSignupHosts = true;
			nagiSignupOpen = (await nagiSignupCheck) ?? false;
			openingSignupHosts = false;
		}
		choosingSignupHost = show;
		signupError = '';
		await tick();
		(show ? signupHeading : createAccountButton)?.focus();
	}

	async function submit(action: AuthAction) {
		if (busy || (action === 'login' && !handle.trim())) return;
		const signupSource = ctaPageType;
		ctaPageType = undefined;
		busy = action;
		oauthError.set(null);
		signupError = '';
		try {
			const options = {
				...(federateOptIn ? { crosspost: true } : {}),
			};
			if (federateOptIn) {
				// 復帰後にクロスポストの有効化を確定させるため保留フラグを立てておく。
				markCrosspostPending();
			}
			if (action !== 'login') {
				if ($oauthReady && !$session) {
					trackSignupEvent(
						'signup_hosting_provider_select',
						'/login',
						signupSource,
						'create_account',
						action,
					);
				}
				await signUp(action, options, signupSource);
			} else await signIn(handle, options, { ctaPageType: signupSource });
		} catch (error) {
			// AUTH-20
			const login = action === 'login';
			const lead = login ? m.loginStartLead() : m.signupStartLead();
			const checkHandle = m.loginStartCheckHandle();
			const failure: ErrorText = isAuthNavigationCancelled(error)
				? m.failureRetry({ lead })
				: describeFailure(
						error,
						lead,
						login
							? {
									rejected: checkHandle,
									auth: checkHandle,
									unknown: checkHandle,
									server: authStartServer,
								}
							: { server: serverForUrl(signupHostUrl(action)) },
					);
			if (login) oauthError.set(failure);
			else signupError = failure;
		} finally {
			busy = null;
		}
	}
</script>

<svelte:window onpagehide={() => (ctaPageType = undefined)} />

<section class="auth-card login-card">
	<header class="login-head">
		<img class="mark" src="/nagi_icon.png" alt="" />
		<div>
			<h1>{m.loginTitle()}</h1>
			{#if loginReason}<p class="path-note login-reason">{loginReason}</p>{/if}
		</div>
	</header>
	<section class="account-path" aria-labelledby="login-existing-title">
		<header class="path-heading">
			<h2 id="login-existing-title">{m.loginExistingTitle()}</h2>
			<p class="path-note" id="login-existing-note">{m.loginExistingNote()}</p>
		</header>
		<div class="handle-field">
			<label for="login-handle">{m.loginHandleLabel()}</label>
			<HandleInput
				id="login-handle"
				bind:value={handle}
				describedby="login-existing-note"
				disabled={busy !== null}
				onsubmit={() => void submit('login')}
			/>
		</div>
		<div class="federate-optin">
			<div>
				<span class="federate-label" id="login-federate-label">{m.loginFederateLabel()}</span>
				<p class="hint" id="login-federate-note">{m.loginFederateNote()}</p>
			</div>
			<ToggleSwitch
				checked={federateOptIn}
				labelledby="login-federate-label"
				describedby="login-federate-note"
				disabled={busy !== null}
				onchange={(next) => (federateOptIn = next)}
			/>
		</div>
		<Button
			variant="primary"
			size="lg"
			block
			disabled={busy !== null || !handle.trim()}
			onclick={() => void submit('login')}
			>{busy === 'login' ? m.loginRedirecting() : m.loginSubmit()}</Button
		>
		{#if $oauthError}<p class="error auth-error" role="alert">{errorTextMessage($oauthError)}</p>
			<ServiceStatusLink failure={$oauthError} />{/if}
	</section>
	<section class="account-path signup-path" aria-labelledby="login-signup-title">
		{#if choosingSignupHost}
			<header class="path-heading">
				<h2 id="login-signup-title" bind:this={signupHeading} tabindex="-1">
					{m.loginSignupHostTitle()}
				</h2>
				<p class="path-note">{m.loginSignupHostNote()}</p>
				<p class="path-note" id="login-signup-return-note">{m.loginSignupReturnNote()}</p>
			</header>
			{#if nagiSignupOpen}
				<div class="signup-host">
					<Button
						class="signup-provider"
						variant="primary"
						size="lg"
						block
						aria-describedby="login-signup-nagi-note login-signup-return-note"
						disabled={busy !== null}
						onclick={() => void submit('nagi')}
					>
						{#if busy === 'nagi'}
							{m.loginSignupRedirecting()}
						{:else}
							<span class="signup-host-name">
								Nagi <span class="signup-recommended">{m.loginSignupRecommended()}</span>
							</span>
						{/if}
						<span aria-hidden="true">→</span>
					</Button>
					<p class="path-note" id="login-signup-nagi-note">{m.loginSignupNagiNote()}</p>
				</div>
			{/if}
			<Button
				class="signup-provider"
				variant="secondary"
				size="lg"
				block
				aria-describedby="login-signup-return-note"
				disabled={busy !== null}
				onclick={() => void submit('bluesky')}
			>
				{busy === 'bluesky' ? m.loginSignupRedirecting() : 'Bluesky'}
				<span aria-hidden="true">→</span>
			</Button>
			{#if signupError}<p class="error auth-error" role="alert">{errorTextMessage(signupError)}</p>
				<ServiceStatusLink failure={signupError} />{/if}
			<Button
				class="signup-back"
				variant="ghost"
				disabled={busy !== null}
				onclick={() => void showSignupHosts(false)}>{m.loginSignupBack()}</Button
			>
		{:else}
			<h2 id="login-signup-title">{m.loginSignupTitle()}</h2>
			<Button
				class="signup-create"
				bind:ref={createAccountButton}
				variant="secondary"
				size="lg"
				block
				disabled={busy !== null || openingSignupHosts}
				onclick={() => void showSignupHosts(true)}>{m.loginCreateAccount()}</Button
			>
		{/if}
	</section>
	<p class="legal-note">
		{m.loginAgreeBefore()}<a href="/terms">{m.termsLink()}</a>{m.loginAgreeSeparator()}<a
			href="/privacy">{m.privacyLink()}</a
		>{m.loginAgreeAfter()}
	</p>
	<a href="/feed">{m.loginBrowse()}</a>
	<!-- AUTH-16: 読み込み直して開き、解析のスクリプトを持ち込まない。 -->
	<a class="move-in-link" href="/move-in" data-sveltekit-reload>{m.loginMoveInLink()}</a>
</section>

<style>
	.login-card {
		width: min(520px, 100%);
		padding: 32px;
		text-align: start;
	}
	.login-head {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-block-end: 24px;
	}
	.login-head .mark {
		flex: none;
		width: 36px;
		height: 36px;
	}
	.login-head h1 {
		margin: 0;
		font-size: 24px;
		font-weight: 600;
		line-height: 1.3;
	}
	.account-path {
		display: grid;
		gap: 16px;
	}
	.account-path h2 {
		margin: 0;
		font-size: 18px;
		font-weight: 600;
		line-height: 1.35;
	}
	.path-heading {
		display: grid;
		gap: 4px;
	}
	.login-card :is(.path-note, .hint, .legal-note, label) {
		color: color-mix(in srgb, var(--text) 25%, var(--text-muted));
	}
	.path-note {
		margin: 0;
		font-size: 14px;
		line-height: 1.5;
		text-wrap: pretty;
	}
	.login-reason {
		margin-block-start: 4px;
	}
	.login-card label {
		margin: 0 0 4px;
		font-weight: 600;
	}
	.federate-optin {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: 12px;
	}
	.federate-label {
		display: block;
		font-size: 14px;
		line-height: 1.4;
	}
	.federate-optin :global(.toggle-switch) {
		min-block-size: 44px;
		min-inline-size: 44px;
	}
	.hint {
		margin: 4px 0 0;
		font-size: 13px;
		line-height: 1.5;
		text-wrap: pretty;
	}
	.auth-error {
		margin: 0;
		font-size: 14px;
		font-weight: 600;
		line-height: 1.5;
		text-wrap: pretty;
	}
	.signup-path {
		margin-block-start: 24px;
		padding-block-start: 24px;
		border-block-start: 1px solid var(--line);
	}
	.signup-path :global(.signup-back) {
		justify-self: start;
		min-block-size: 44px;
	}
	.signup-path :global(.signup-provider) {
		justify-content: space-between;
	}
	.signup-host {
		display: grid;
		gap: 8px;
	}
	.signup-host-name {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.signup-recommended {
		padding: 2px 8px;
		border-radius: var(--r-sm);
		background: var(--surface-1);
		color: var(--accent-strong);
		font-size: 12px;
		font-weight: 600;
		line-height: 1.5;
	}
	.legal-note {
		margin-block: 24px 0;
		font-size: 13px;
		line-height: 1.7;
	}
	.login-card .move-in-link {
		margin-block-start: 12px;
		color: color-mix(in srgb, var(--text) 25%, var(--text-muted));
		font-size: 12px;
		text-decoration: underline;
	}
	.legal-note a {
		color: var(--accent-strong);
		text-decoration: underline;
	}
	@media (max-width: 767px) {
		.login-card {
			margin-block: 0 16px;
			padding: 20px 16px;
			border: 0;
			background: transparent;
		}
		.login-head .mark {
			display: none;
		}
	}
	@media (max-width: 767px) and (max-height: 680px) {
		.login-card {
			padding: 8px 12px 16px;
		}
		.login-head {
			margin-block-end: 12px;
		}
		.login-head h1 {
			font-size: 22px;
		}
		.account-path {
			gap: 8px;
		}
		.account-path h2 {
			font-size: 16px;
		}
		.handle-field {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
			gap: 8px;
		}
		.handle-field label {
			margin: 0;
		}
		.handle-field :global(input) {
			min-block-size: 44px;
			padding: 8px 12px;
		}
		.account-path :global(.btn-lg) {
			min-block-size: 44px;
			padding-block: 8px;
		}
		.signup-path {
			margin-block-start: 16px;
			padding-block-start: 8px;
		}
	}
</style>
