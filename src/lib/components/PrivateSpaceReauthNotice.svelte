<script lang="ts">
	import { notifyReauthFailure } from '$lib/oauth/reauthorize-failure';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';
	import { privateStorage } from '$lib/private-space/state.svelte';

	// AUTH-09。grantedOptIns は保存先が自分の PDS なら space の権限を含める。
	let busy = $state(false);

	async function reauthorize() {
		const current = $session;
		if (!current || busy) return;
		busy = true;
		try {
			const options = await grantedOptIns();
			if ($session !== current) return;
			setOAuthReturnTo(location.pathname + location.search + location.hash);
			await signIn(current.did, { ...options, refreshPermissions: true });
		} catch (cause) {
			notifyReauthFailure(cause);
		} finally {
			busy = false;
		}
	}
</script>

{#if $session && privateStorage.needsReauth}
	<aside class="private-space-reauth" role="status">
		<span>{m.privateSpaceReauthNeeded()}</span>
		<Button variant="secondary" size="sm" type="button" disabled={busy} onclick={reauthorize}>
			{#if busy}<Spinner inline size="sm" decorative />{/if}
			{m.privateSpaceReauth()}
		</Button>
	</aside>
{/if}

<style>
	.private-space-reauth {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		margin: 0 0 1rem;
		padding: 0.75rem 0.9rem;
		border-radius: var(--radius-md, 10px);
		background: var(--surface-muted, rgba(127, 127, 127, 0.1));
		color: var(--text-muted, inherit);
		font-size: 0.85rem;
		line-height: 1.6;
	}
</style>
