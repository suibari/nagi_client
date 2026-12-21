<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { reauthFailure } from '$lib/oauth/reauthorize-failure';
	import Button from '$lib/components/Button.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';

	let busy = $state(false);
	let error = $state<ErrorText>('');

	async function reauthorize() {
		if (!$session || busy) return;
		busy = true;
		error = '';
		try {
			setOAuthReturnTo(location.pathname + location.search + location.hash);
			await signIn($session.did, { ...(await grantedOptIns()), refreshPermissions: true });
		} catch (cause) {
			error = reauthFailure(cause);
		} finally {
			busy = false;
		}
	}
</script>

{#if $session}
	<Button variant="secondary" type="button" disabled={busy} onclick={reauthorize}>
		{busy ? m.standardSiteReauthPending() : m.bookmarkRefreshPermissions()}
	</Button>
	{#if error}<p class="error" role="alert">{errorTextMessage(error)}</p>
		<ServiceStatusLink failure={error} />{/if}
{/if}
