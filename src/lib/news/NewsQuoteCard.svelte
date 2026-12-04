<script lang="ts">
	import type { ActorView, NewsView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { safeNewsImageUrl } from './image';
	import BotQuoteCard from '$lib/components/BotQuoteCard.svelte';
	import LinkCard from '$lib/components/LinkCard.svelte';
	let { news, botActor }: { news: NewsView; botActor?: ActorView } = $props();
	let card = $derived({
		uri: news.url,
		title: news.title,
		description: news.sourceName,
		thumb: safeNewsImageUrl(news.image),
	});
</script>

<BotQuoteCard
	{botActor}
	datetime={news.createdAt}
	comment={news.botComment}
	unavailable={news.unavailable}
	unavailableLabel={m.newsUnavailable()}
>
	<LinkCard {card} />
</BotQuoteCard>
