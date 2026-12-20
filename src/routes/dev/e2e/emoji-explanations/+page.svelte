<script lang="ts">
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import type { EmojiView, Facet, PostView, ReactionView } from '$lib/api/types';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/**
	 * 絵文字の解説（EMOJI-09）とミュートの本文表示（EMOJI-07）の確認用。
	 * 本文とリアクションに同じカスタム絵文字（:neko:）と、解説の無い絵文字（:plain:）を置く。
	 * 解説は com.suibari.nagi.getEmojiExplanations へ飛ぶので、e2e ではそこを差し替える。
	 */
	let ready = $state(false);
	const viewerDid = 'did:plc:explain-viewer';
	const maker = 'did:plc:emoji-maker';
	const custom = (name: string): EmojiView => ({
		uri: `at://${maker}/blue.moji.collection.item/${name}`,
		cid: `bafy-${name}`,
		did: maker,
		name: `:${name}:`,
		url: `/api/emoji-asset/${maker}/${name}/bafy-${name}`,
		mediaType: 'image/png',
	});
	const neko = custom('neko');
	const plain = custom('plain');
	const text = 'きょうも :neko: だよ :plain:';
	const bytes = (value: string) => new TextEncoder().encode(value).length;
	const facet = (emoji: EmojiView): Facet => {
		const start = bytes(text.slice(0, text.indexOf(emoji.name)));
		return {
			index: { byteStart: start, byteEnd: start + bytes(emoji.name) },
			features: [
				{
					$type: 'com.suibari.nagi.richtext#bluemoji',
					ref: { uri: emoji.uri, cid: emoji.cid },
					did: emoji.did,
					name: emoji.name,
					mediaType: emoji.mediaType,
				},
			],
		} as unknown as Facet;
	};
	const reactions: ReactionView[] = [
		{ emoji: ':neko:', bluemoji: neko, reactors: [], hasMoreReactors: true },
		{ emoji: '🎉', reactors: [], hasMoreReactors: true },
	];
	const post: PostView = {
		uri: `at://did:plc:explain-author/com.suibari.nagi.post/explain`,
		cid: 'bafy-explain',
		author: { did: 'did:plc:explain-author', handle: 'author.nagi.example' },
		text,
		facets: [facet(neko), facet(plain)],
		createdAt: '2026-12-20T00:00:00.000Z',
		indexedAt: '2026-12-20T00:00:00.000Z',
		reactions,
		isBot: false,
		isAffirmation: false,
	};

	onMount(() => {
		let fake = false;
		const unsubscribe = oauthReady.subscribe((isReady) => {
			if (!isReady || ready) return;
			if (!get(session)) {
				fake = true;
				session.set({
					did: viewerDid,
					fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
					getTokenInfo: async () => ({ scope: '' }),
				} as unknown as OAuthSession);
			}
			ready = true;
		});
		return () => {
			unsubscribe();
			if (fake) session.set(null);
		};
	});
</script>

<svelte:head><title>絵文字の解説 E2E</title></svelte:head>

{#if ready}
	<section data-testid="post">
		<ChatBubble {post} />
	</section>
{/if}
