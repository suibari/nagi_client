<script lang="ts">
	import { onMount } from 'svelte';
	import { getBotSprite } from '$lib/api/appview';
	import type { BotSpriteView } from '$lib/api/types';
	import BotNowContent from '$lib/bot-now/BotNowContent.svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';

	// ログイン中に「Nagiに投稿」で投稿欄が開くことを確かめる（UI-18）。
	const did = 'did:plc:playwright-bot-now-share';
	const PIXEL =
		'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
	// /api/bot-sprite を返す環境ではその絵を使い（見本の撮影用）、無ければ1pxの絵を使う。
	let sprite = $state<BotSpriteView>({
		id: 1,
		status: 'FreeTime',
		image: PIXEL,
		width: 128,
		height: 128,
		updatedAt: '2026-12-10T03:00:00.000Z',
	});
	let ready = $state(false);

	onMount(() => {
		session.set({
			did,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		} as unknown as OAuthSession);
		getBotSprite()
			.then((result) => {
				if (result.sprite) sprite = result.sprite;
			})
			.catch(() => undefined)
			.finally(() => (ready = true));
		return () => {
			composerHost.hide();
			session.set(null);
		};
	});
</script>

<svelte:head><title>いまのbotたんの画像 E2E</title></svelte:head>

<section class="e2e-fixture" data-testid="bot-now-share-fixture">
	<h1>いまのbotたんの画像 E2E</h1>
	{#if ready}
		<div class="e2e-bot-now"><BotNowContent {sprite} hour={12} /></div>
	{/if}
</section>

<style>
	.e2e-fixture {
		padding-block: 24px;
	}
	.e2e-bot-now {
		max-inline-size: 320px;
	}
</style>
