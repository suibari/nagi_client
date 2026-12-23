<script lang="ts">
	import { onMount } from 'svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/** 名刺の候補と ON/OFF の確認用（PROFILE-25・NOTIFY-18）。AppView は e2e で差し替える。 */
	let ready = $state(false);
	onMount(() =>
		oauthReady.subscribe((restored) => {
			if (!restored || ready) return;
			session.set({
				did: 'did:plc:playwright-card',
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: 'atproto' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);
</script>

{#if ready}
	<a href="/settings/card">Open card settings</a>
	<a href="/settings/business-card">Open legacy card settings</a>
	<a href="/notifications">Open notifications</a>
	<a href="/profile/did:plc:playwright-card">Open profile</a>
{/if}
