<script lang="ts">
	import type { ActorView, RadioQuoteView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import BotQuoteCard from '$lib/components/BotQuoteCard.svelte';
	import LinkCard from '$lib/components/LinkCard.svelte';
	import { radioComment } from './share';
	import { radioSongCard } from './song-card';

	let { radio, botActor }: { radio: RadioQuoteView; botActor?: ActorView } = $props();
	const comment = $derived(radioComment({ comment: '', ...radio }));
	const card = $derived(radioSongCard({ ...radio, comment }));
</script>

<BotQuoteCard
	{botActor}
	datetime={radio.publishedAt}
	{comment}
	unavailable={radio.unavailable}
	unavailableLabel={m.radioUnavailable()}
>
	{#if card}<div class="radio-quote-card">
			<LinkCard card={{ ...card, description: m.radioQuoteLabel() }} />
		</div>{/if}
</BotQuoteCard>

<style>
	/* 正方形のジャケットを切り抜かず、画像全体を見せる（RadioContent と同じ）。 */
	.radio-quote-card :global(.link-card > img) {
		width: 108px;
		height: 108px;
		object-fit: contain;
		align-self: center;
	}
</style>
