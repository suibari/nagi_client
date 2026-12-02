<script lang="ts">
	import type { ActorView, PostView } from '$lib/api/types';
	import QuoteCard from './QuoteCard.svelte';
	import NewsQuoteCard from '$lib/news/NewsQuoteCard.svelte';
	import RadioQuoteCard from '$lib/radio/RadioQuoteCard.svelte';

	let { quote, botActor }: { quote: NonNullable<PostView['quote']>; botActor?: ActorView } =
		$props();
</script>

{#if quote.kind === 'post'}<QuoteCard post={quote.post} />
{:else if quote.kind === 'news'}<NewsQuoteCard news={quote.news} {botActor} />
{:else if quote.kind === 'radio'}<RadioQuoteCard radio={quote.radio} {botActor} />{/if}
