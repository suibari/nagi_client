<script lang="ts">
	import { onMount } from 'svelte';
	import type { EmojiView, PostView, ReactionView } from '$lib/api/types';
	import { page } from '$app/state';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import EmojiFavoritesEditor from '$lib/components/EmojiFavoritesEditor.svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';

	/**
	 * 絵文字を選ぶときの大きさ（EMOJI-08）の確認用。リアクションの付いた他人の投稿を出し、
	 * そこからクイックパレットと全件ピッカーを開く。絵文字の画像は e2e で差し替える。
	 */
	const viewerDid = 'did:plc:emoji-size-viewer';
	let ready = $state(false);
	const showFavorites = $derived(page.url.searchParams.has('favorites'));
	const emoji = (name: string): EmojiView => ({
		uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`,
		cid: `bafy-${name}`,
		did: 'did:plc:emoji-maker',
		name: `:${name}:`,
		url: `/api/emoji-asset/${name}`,
		mediaType: 'image/png',
	});
	const reactors = [
		{ did: 'did:plc:emoji-size-a', handle: 'a.nagi.example', displayName: 'あおい' },
		{ did: 'did:plc:emoji-size-b', handle: 'b.nagi.example', displayName: 'みどり' },
	];
	const reactions: ReactionView[] = [
		{ emoji: ':neko:', bluemoji: emoji('neko'), reactors: [reactors[0]], reactedByMe: true },
		{ emoji: '😊', reactors: [reactors[0], reactors[1]] },
		{ emoji: ':usagi:', bluemoji: emoji('usagi'), reactors: [reactors[1]] },
		{ emoji: '🎉', reactors: [reactors[1]] },
	];
	const post: PostView = {
		uri: 'at://did:plc:emoji-size-other/com.suibari.nagi.post/one',
		cid: 'bafy-one',
		author: {
			did: 'did:plc:emoji-size-other',
			handle: 'other.nagi.example',
			displayName: 'ほかの人',
		},
		text: '今日は散歩に行きました。',
		createdAt: '2026-12-17T00:00:00.000Z',
		indexedAt: '2026-12-17T00:00:00.000Z',
		reactions,
		isBot: false,
		isAffirmation: false,
	};

	onMount(() => {
		session.set({
			did: viewerDid,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		} as unknown as OAuthSession);
		ready = true;
		return () => session.set(null);
	});
</script>

<svelte:head><title>絵文字の大きさ E2E</title></svelte:head>

<section class="e2e-fixture" data-testid="emoji-size-fixture">
	{#if ready}
		{#if showFavorites}<EmojiFavoritesEditor />{:else}<ChatBubble {post} />{/if}
	{/if}
</section>

<style>
	.e2e-fixture {
		padding-block: 24px;
	}
</style>
