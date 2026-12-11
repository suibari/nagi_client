<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { resolveFeedTab } from '$lib/feed-tabs/resolve';
	import FeedShell from '$lib/components/FeedShell.svelte';

	/**
	 * フィード既読のアカウント分離の確認用（UNREAD-02）。仮のセッションでホームを描き、
	 * ボタンで別のアカウントへ切り替える。AppView への呼び出しは e2e で差し替える。
	 */
	const signIn = (did: string) =>
		session.set({
			did,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: 'atproto' }),
		} as unknown as OAuthSession);
	let ready = $state(false);
	onMount(() => {
		signIn('did:plc:account-a');
		ready = true;
		return () => session.set(null);
	});
	const did = $derived($session?.did);
	const spec = $derived(resolveFeedTab({ id: 'home', kind: 'list' }, { did }));
</script>

<button type="button" onclick={() => signIn('did:plc:account-b')}>Bに切り替え</button>
<p data-testid="viewer">{did}</p>
{#if ready && did}
	{#key did}<FeedShell {spec} hideWelcome />{/key}
{/if}
