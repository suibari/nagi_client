<script lang="ts">
	import { onMount } from 'svelte';
	import type { PostView, ReactionView } from '$lib/api/types';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';

	const viewerDid = 'did:plc:playwright-trilines-viewer';
	const friend = {
		did: 'did:plc:playwright-trilines-friend',
		handle: 'friend.nagi.example',
		displayName: 'なかま',
	};
	const reactions: ReactionView[] = [
		{ emoji: '🌸', reactors: [friend] },
		{ emoji: '❤️', reactors: [friend] },
	];
	const diary = (
		did: string,
		rkey: string,
		lines: string[],
		extra: Partial<PostView> & { liked?: boolean } = {},
	): PostView => {
		const { liked, ...rest } = extra;
		return {
			uri: `at://${did}/com.suibari.trilinesat.diary/${rkey}`,
			cid: `bafy-${rkey}`,
			author: { did, handle: `${rkey}.nagi.example`, displayName: 'すいばり' },
			text: lines.join('\n'),
			createdAt: '2026-12-09T12:30:00.000Z',
			indexedAt: '2026-12-09T12:30:00.000Z',
			reactions: [],
			isBot: false,
			isAffirmation: false,
			trilines: { lines: lines.map((text) => ({ text })), liked },
			...rest,
		};
	};
	const lines = ['朝の散歩で猫に会えた', 'お昼のスープがおいしかった', '早めに寝られそう'];
	const ownLiked = diary(viewerDid, 'own-liked', lines, { liked: true, reactions });
	const otherLiked = diary('did:plc:playwright-trilines-other', 'other-liked', lines, {
		liked: true,
		reactions: [{ emoji: '👍', reactors: [] }],
	});
	const ownOnlyTrilines = diary(viewerDid, 'own-only-trilines', lines, {
		liked: true,
		reactions: [{ emoji: '👍', reactors: [friend] }],
	});
	const notLiked = diary('did:plc:playwright-trilines-other', 'not-liked', lines, {
		liked: false,
		reactions,
	});
	const legacy = diary('did:plc:playwright-trilines-other', 'legacy', lines);
	let ready = $state(false);

	onMount(() => {
		// ?guest=1 でログインしていない閲覧者を再現する。
		if (!new URL(location.href).searchParams.has('guest')) {
			session.set({
				did: viewerDid,
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: '' }),
			} as unknown as OAuthSession);
		}
		ready = true;
		return () => session.set(null);
	});
</script>

<svelte:head><title>3行日記の♡ E2E</title></svelte:head>

{#if ready}
	<section data-testid="own-liked"><ChatBubble post={ownLiked} /></section>
	<section data-testid="own-only-trilines"><ChatBubble post={ownOnlyTrilines} /></section>
	<section data-testid="other-liked"><ChatBubble post={otherLiked} /></section>
	<section data-testid="not-liked"><ChatBubble post={notLiked} /></section>
	<section data-testid="legacy"><ChatBubble post={legacy} /></section>
{/if}
