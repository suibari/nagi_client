<script lang="ts">
	import { onMount } from 'svelte';
	import type { PostView, ReactionView } from '$lib/api/types';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';
	import { APPVIEW_DID } from '$lib/post/appview-uri';

	/**
	 * リアクションのおすすめ（EMOJI-15）の確認用。他人のポスト・ブログ・こっそりを並べる。
	 * 候補は com.suibari.nagi.suggestEmojis から来るので、e2e ではそこを差し替える。
	 */
	const viewerDid = 'did:plc:suggest-viewer';
	let ready = $state(false);
	const post = (uri: string, text: string, extra: Partial<PostView> = {}): PostView => ({
		uri,
		cid: `bafy-${uri.slice(uri.lastIndexOf('/') + 1)}`,
		author: { did: 'did:plc:suggest-author', handle: 'author.nagi.example', displayName: 'あおい' },
		text,
		createdAt: '2026-12-22T00:00:00.000Z',
		indexedAt: '2026-12-22T00:00:00.000Z',
		reactions: [],
		isBot: false,
		isAffirmation: false,
		...extra,
	});
	// 自分が付けた :inu: は候補から除かれる。
	const ownReaction: ReactionView[] = [
		{
			emoji: ':inu:',
			bluemoji: {
				uri: 'at://did:plc:emoji-maker/blue.moji.collection.item/inu',
				cid: 'bafy-inu',
				did: 'did:plc:emoji-maker',
				name: ':inu:',
				url: '/api/emoji-asset/inu',
				mediaType: 'image/png',
			},
			reactors: [],
			reactedByMe: true,
			viewerReactionUri: `at://${viewerDid}/com.suibari.nagi.reaction/inu`,
		},
	];

	onMount(() =>
		oauthReady.subscribe((isReady) => {
			if (!isReady || ready) return;
			session.set({
				did: viewerDid,
				fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
				getTokenInfo: async () => ({ scope: '' }),
			} as unknown as OAuthSession);
			ready = true;
		}),
	);
</script>

<svelte:head><title>おすすめ絵文字 E2E</title></svelte:head>

{#if ready}
	<section data-testid="nagi-post">
		<ChatBubble
			post={post(
				'at://did:plc:suggest-author/com.suibari.nagi.post/3post',
				'うちのねこが日向ぼっこしながら寝ていました',
				{ reactions: ownReaction },
			)}
		/>
	</section>
	<section data-testid="blog-post">
		<ChatBubble
			post={post(
				'at://did:plc:suggest-author/com.suibari.nagi.post/3blog',
				'# 冬の朝ごはん\n\nあたたかいスープをつくりました。',
				{ article: true },
			)}
		/>
	</section>
	<section data-testid="kossori-post">
		<ChatBubble post={post(`at://${APPVIEW_DID}/com.suibari.nagi.post/3kossori`, 'こっそり')} />
	</section>
{/if}
