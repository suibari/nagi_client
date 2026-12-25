<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/**
	 * 季節イベントの公開前プレビューの確認用（SEASON-28）。?did= の仮のセッションでログインし、
	 * 各ページへ移る。AppView は e2e で差し替える（運営者かどうかも e2e の応答で決める）。
	 */
	let ready = $state(false);
	onMount(() =>
		oauthReady.subscribe((restored) => {
			if (!restored || ready) return;
			session.set({
				did: page.url.searchParams.get('did') ?? 'did:plc:playwright-season-preview',
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: 'atproto' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);
</script>

{#if ready}
	<a href="/diary?tab=wrapped&preview=1">Open wrapped preview</a>
	<a href="/diary?tab=wrapped&preview=1&refresh=1">Regenerate wrapped preview</a>
	<a href="/diary?tab=wrapped">Open wrapped</a>
	<a href="/hatsunagi?preview=1">Open hatsunagi preview</a>
	<a href="/hatsunagi">Open hatsunagi</a>
{/if}
