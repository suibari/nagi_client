<script lang="ts">
	import type { Snippet } from 'svelte';
	import { _ } from '../lib/i18n';
	import { resendVerification } from '../lib/auth.svelte';
	import type { Did } from '../lib/types/branded';
	import { isOk } from '../lib/types/result';
	import { registrationErrorKey } from './registration-errors';

	interface Props {
		did: Did;
		email: string;
		busy: boolean;
		code: string;
		errorKey: string | null;
		onVerify: () => void;
		onResend: () => void;
		children?: Snippet;
	}
	let {
		did,
		email,
		busy,
		code = $bindable(),
		errorKey,
		onVerify,
		onResend,
		children,
	}: Props = $props();

	let resend = $state<'idle' | 'sending' | 'sent'>('idle');
	let resendErrorKey = $state<string | null>(null);
	const shownErrorKey = $derived(resendErrorKey ?? errorKey);

	function verify(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !code.trim()) return;
		resend = 'idle';
		resendErrorKey = null;
		onVerify();
	}

	async function resendCode() {
		if (resend === 'sending') return;
		resend = 'sending';
		resendErrorKey = null;
		onResend();
		const result = await resendVerification(did);
		if (isOk(result)) resend = 'sent';
		else {
			resend = 'idle';
			resendErrorKey = registrationErrorKey(result.error);
		}
	}
</script>

<h1>{$_('nagi.verify.title')}</h1>
<p class="nagi-lead">{$_('nagi.verify.lead', { values: { email } })}</p>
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
	{#if shownErrorKey}<p class="nagi-problem" role="alert">{$_(shownErrorKey)}</p>{/if}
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
<p class="nagi-note">{$_('nagi.verify.notArriving')}</p>
{@render children?.()}
