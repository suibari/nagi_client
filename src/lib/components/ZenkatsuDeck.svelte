<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import CardCollection from './CardCollection.svelte';

	let { did }: { did: string } = $props();
</script>

<section class="block">
	<h2>{m.deckCardsTitle()}</h2>
	<p class="board-hint">
		{m.deckBoardHint()}
		<a href="/cards?tab=board">{m.deckBoardLink()} →</a>
	</p>
	<CardCollection {did} isSelf />
</section>

<style>
	.block {
		padding-block-end: 1.5rem;
	}
	h2 {
		padding: 1rem 1rem 0.5rem;
		font-size: 0.95rem;
	}
	.board-hint {
		margin: 0;
		padding: 0 1rem;
		color: var(--text-muted);
		font-size: 0.82rem;
	}
	.board-hint a {
		margin-inline-start: 0.3em;
		color: var(--accent-strong);
		font-weight: 700;
		white-space: nowrap;
	}
</style>
