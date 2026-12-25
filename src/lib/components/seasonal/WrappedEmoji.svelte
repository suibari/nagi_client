<script lang="ts">
	import { getEmoji } from '$lib/api/appview';
	import type { EmojiView, WrappedEmojiView } from '$lib/api/types';
	import BluemojiMedia from '../BluemojiMedia.svelte';
	import { mutedEmoji } from '$lib/emoji/hiddenEmoji';

	/**
	 * ふりかえりの絵文字1つ。カスタム絵文字は定義を引いて画像で出し、引けなければ名前で出す。
	 * 引けた定義は custom で親へ返す（解説の入口に使う）。
	 */
	let { item, custom = $bindable() }: { item: WrappedEmojiView; custom?: EmojiView } = $props();
	// 以前の集計は異体字セレクタを外していた。文字表示が既定の1文字（☀ など）は絵文字として出す。
	const glyph = $derived(
		[...item.emoji].length === 1 && !/\p{Emoji_Presentation}/u.test(item.emoji)
			? `${item.emoji}\uFE0F`
			: item.emoji,
	);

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

<!-- 絵文字ミュートした絵文字は、本文と同じく画像の代わりに名前で示す（EMOJI-07）。 -->
{#if custom && mutedEmoji(custom)}
	<span class="name">{item.emoji}</span>
{:else if custom}
	<BluemojiMedia emoji={custom} class="wrapped-emoji-media" loading="eager" />
{:else if item.emojiUri}
	<span class="name">{item.emoji}</span>
{:else}
	<span class="glyph">{glyph}</span>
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
