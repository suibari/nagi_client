<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { resolveFeedTab } from '$lib/feed-tabs/resolve';
	import FeedShell from '$lib/components/FeedShell.svelte';

	/**
	 * フィード既読のアカウント分離の確認用（UNREAD-02）。仮のセッションでホームを描き、
	 * ボタンで別のアカウントへ切り替える。AppView への呼び出しは e2e で差し替える。
	 * 前回の続きの案内（FEED-14）の確認のため、タブの切り替えと、フィードを外して
	 * 戻す操作（同じページ内での再訪）もできる。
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
	let tab = $state<'home' | 'global'>('home');
	let shown = $state(true);
	const spec = $derived(
		resolveFeedTab(
			tab === 'home'
				? { id: 'home', kind: 'list', source: 'home' }
				: { id: 'global', kind: 'global' },
			{ did },
		),
	);
</script>

<button type="button" onclick={() => signIn('did:plc:account-b')}>Bに切り替え</button>
<button type="button" onclick={() => (tab = tab === 'home' ? 'global' : 'home')}
	>タブを切り替え</button
>
<button type="button" onclick={() => (shown = !shown)}>フィードを外す・戻す</button>
<p data-testid="viewer">{did}</p>
{#if ready && did && shown}
	{#key did}<FeedShell {spec} hideWelcome />{/key}
{/if}
