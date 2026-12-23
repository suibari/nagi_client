<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import BotReplySettingsPage from '../../../settings/bot-reply/+page.svelte';

	/** リプライ設定の確認用。仮のセッションで設定画面を描き、AppView は e2e で差し替える。 */
	let ready = $state(false);
	onMount(() => {
		session.set({
			did: 'did:plc:bot-reply-settings-viewer',
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: 'atproto' }),
		} as unknown as OAuthSession);
		ready = true;
		return () => session.set(null);
	});
</script>

{#if ready}<BotReplySettingsPage />{/if}
