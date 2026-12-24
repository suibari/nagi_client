<script lang="ts">
	import { onMount } from 'svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/** おるすばんbotたん（FEED-33・FEED-34・UI-30・PROFILE-26〜28・NOTIFY-19）の確認用。AppView は e2e で差し替える。 */
	let ready = $state(false);
	onMount(() =>
		oauthReady.subscribe((restored) => {
			if (!restored || ready) return;
			session.set({
				did: 'did:plc:playwright-home-digest',
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: 'atproto' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);
</script>

{#if ready}
	<a href="/?tab=home">Open Home</a>
	<a href="/settings/bot-automation">Open bot automation settings</a>
	<a href="/settings/notifications">Open notification settings</a>
	<a href="/?tab=home&setup=home-digest">Start home digest setup</a>
{/if}
