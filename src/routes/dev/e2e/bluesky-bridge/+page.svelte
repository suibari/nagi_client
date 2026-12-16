<script lang="ts">
	import { onMount } from 'svelte';
	import { blueskyBridgeOffer } from '$lib/bluesky-bridge/offer.svelte';
	import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/**
	 * Blueskyからの引き継ぎ（PROFILE-11・PROFILE-12・DIARY-10）の確認用。AppView と PDS はテスト側でモックする。
	 * 「Start as a new user」で新規作成直後の状態（案内→チュートリアル）を作る。
	 */
	const did = 'did:plc:playwright-bridge';
	let ready = $state(false);
	onMount(() =>
		oauthReady.subscribe((restored) => {
			if (!restored || ready) return;
			session.set({
				did,
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: '' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);

	function startAsNewUser() {
		for (const key of [`nagi-bluesky-bridge-offer:${did}`, `nagi-welcome-tutorial:${did}`]) {
			try {
				localStorage.removeItem(key);
			} catch {
				// 確認用ページなので、消せなくても続ける。
			}
		}
		blueskyBridgeOffer.start(did);
		welcomeTutorial.start(did);
	}
</script>

{#if ready}
	<div class="controls">
		<button type="button" onclick={startAsNewUser}>Start as a new user</button>
		<a href="/settings/bluesky-bridge">Open bridge settings</a>
		<a href="/?tab=home">Open Home</a>
		<a href="/settings">Open settings</a>
		<a href="/diary?date=2020-02-14">Open seeded diary</a>
	</div>
{/if}

<style>
	.controls {
		display: flex;
		gap: 12px;
		padding: 16px;
	}
</style>
