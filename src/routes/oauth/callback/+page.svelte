<script lang="ts">
	import { errorTextMessage } from '$lib/errors/failure-message';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import { goto } from '$app/navigation';
	import { m } from '$lib/i18n/i18n.svelte';
	import { consumeOAuthReturnTo, oauthError, oauthReady, session } from '$lib/oauth/session.svelte';

	$effect(() => {
		if ($oauthReady && $session) void goto(consumeOAuthReturnTo() ?? '/');
	});
</script>

<section class="auth-card">
	<img class="mark large" src="/nagi_icon.png" alt="" />
	{#if $oauthReady && !$session}
		<h1>{m.oauthErrorTitle()}</h1>
		{#if $oauthError}<p class="error">{errorTextMessage($oauthError)}</p>
			<ServiceStatusLink failure={$oauthError} />{/if}
	{:else}
		<h1>{m.oauthLoggingIn()}</h1>
		<p>{m.oauthBody()}</p>
	{/if}
	<a href="/">{m.backToTimeline()}</a>
</section>
