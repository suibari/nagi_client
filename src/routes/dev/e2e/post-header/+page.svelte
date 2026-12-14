<script lang="ts">
	import { onMount } from 'svelte';
	import type { ActorView, PostView } from '$lib/api/types';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';

	const viewer = 'did:plc:playwright-post-header';
	const ref = (key: string) => ({
		uri: `at://${viewer}/app.bsky.feed.post/${key}`,
		cid: `bafy-${key}`,
	});
	let ready = $state(false);

	function post(key: string, author: ActorView, extra: Partial<PostView> = {}): PostView {
		return {
			uri: `at://${author.did}/com.suibari.nagi.post/${key}`,
			cid: `bafy-${key}`,
			author,
			text: '見出しの並びを確かめる投稿です。',
			createdAt: '2026-12-13T09:30:00.000Z',
			indexedAt: '2026-12-13T09:30:00.000Z',
			reactions: [],
			isBot: false,
			isAffirmation: false,
			...extra,
		};
	}
	const badged = {
		currentTitle: { ja: '鏡音への愛を抱くファン', en: 'Fan devoted to Kagamine' },
		zenkatsuChief: true,
	};
	const other = { did: 'did:plc:other-author', handle: 'other.example' };
	const mineAuthor = { did: viewer, handle: 'me.example' };
	const crosspost = { root: ref('root'), tail: ref('root'), threadRoot: ref('root') };
	const posts = [
		post('other-badges', { ...other, displayName: 'ほかの人', ...badged }, { crossposted: true }),
		post('other-badges-only', { ...other, displayName: 'ほかの人', ...badged }),
		post('other-plain', { ...other, displayName: 'バッジの無い人' }),
		post(
			'other-long',
			{ ...other, displayName: 'とても長い表示名を持っているほかの人'.repeat(3), ...badged },
			{ crossposted: true },
		),
		post('mine-badges', { ...mineAuthor, displayName: 'わたし', ...badged }, { crosspost }),
		post('mine-badges-only', { ...mineAuthor, displayName: 'わたし', ...badged }),
		post('mine-plain', { ...mineAuthor, displayName: 'わたし' }),
	];

	onMount(() => {
		session.set({
			did: viewer,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		} as unknown as OAuthSession);
		ready = true;
		return () => session.set(null);
	});
</script>

<svelte:head><title>投稿見出し E2E</title></svelte:head>

<section class="timeline" data-testid="post-header-fixture">
	{#if ready}
		{#each posts as item (item.uri)}
			<div data-testid={item.uri.split('/').pop()}>
				<ChatBubble post={item} displayOnly />
			</div>
		{/each}
	{/if}
</section>

<style>
	.timeline {
		padding-block: 24px;
	}
</style>
