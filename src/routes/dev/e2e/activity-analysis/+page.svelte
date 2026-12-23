<script lang="ts">
	import { onMount } from 'svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/** アクティビティ解析のスイッチの確認用（PROFILE-22・UI-28・DIARY-13）。AppView は e2e で差し替える。 */
	let ready = $state(false);
	onMount(() =>
		oauthReady.subscribe((restored) => {
			if (!restored || ready) return;
			// 実際の設定画面・/diary へ移っても同じ仮のセッションを使う。
			session.set({
				did: 'did:plc:playwright-activity-analysis',
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: 'atproto' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);
</script>

{#if ready}
	<a href="/settings/activity-analysis">Open activity analysis settings</a>
	<a href="/diary?date=2026-12-20">Open diary deep link</a>
	<a href="/settings">Open settings</a>
	<a href="/settings/diary">Open legacy diary settings</a>
{/if}
