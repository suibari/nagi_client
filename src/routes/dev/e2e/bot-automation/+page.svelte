<script lang="ts">
	import { onMount } from 'svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/** botたんの自動機能のスイッチの確認用（PROFILE-23・UI-28・RADIO-05）。AppView は e2e で差し替える。 */
	let ready = $state(false);
	onMount(() =>
		oauthReady.subscribe((restored) => {
			if (!restored || ready) return;
			session.set({
				did: 'did:plc:playwright-bot-automation',
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: 'atproto' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);
</script>

{#if ready}
	<a href="/settings/bot-automation">Open bot automation settings</a>
	<a href="/radio">Open radio</a>
	<a href="/settings">Open settings</a>
{/if}
