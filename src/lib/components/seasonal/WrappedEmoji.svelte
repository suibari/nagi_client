<script lang="ts">
	import { getEmoji } from '$lib/api/appview';
	import type { EmojiView, WrappedEmojiView } from '$lib/api/types';
	import BluemojiMedia from '../BluemojiMedia.svelte';

	/** ふりかえりの絵文字1つ。カスタム絵文字は定義を引いて画像で出し、引けなければ名前で出す。 */
	let { item }: { item: WrappedEmojiView } = $props();
	let custom = $state<EmojiView>();

	$effect(() => {
		const uri = item.emojiUri;
		custom = undefined;
		if (!uri) return;
		let cancelled = false;
		getEmoji(uri)
			.then((response) => {
				if (!cancelled) custom = response.emoji;
			})
			.catch(() => {});
		return () => {
			cancelled = true;
		};
	});
</script>

{#if custom}
	<BluemojiMedia emoji={custom} class="wrapped-emoji-media" loading="eager" />
{:else if item.emojiUri}
	<span class="name">{item.emoji}</span>
{:else}
	<span class="glyph">{item.emoji}</span>
{/if}

<style>
	.glyph {
		font-size: inherit;
		line-height: 1;
	}
	.name {
		font-size: 0.8rem;
		color: var(--text-muted);
		word-break: break-all;
	}
	:global(.wrapped-emoji-media) {
		width: var(--wrapped-emoji-size, 2.4rem);
		height: var(--wrapped-emoji-size, 2.4rem);
	}
</style>
