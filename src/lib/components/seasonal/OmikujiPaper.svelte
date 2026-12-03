<script lang="ts">
	import type { ActorView, OmikujiPaperView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import Avatar from '../Avatar.svelte';

	/** おみくじの紙（SEASON-10）。縦長の紙に、タイトル・3項目・botたんの解説を書く。 */
	let { paper, actor }: { paper: OmikujiPaperView; actor?: ActorView } = $props();
	const ja = $derived(i18n.locale === 'ja');
	const comment = $derived(ja ? paper.commentJa : (paper.commentEn ?? paper.commentJa));
</script>

<article class="paper" aria-label={paper.title}>
	<div class="band">{m.hatsunagiFortune()}</div>
	<div class="body">
		<h3 class="title">{paper.title}</h3>
		<div class="items">
			<p class="items-head">{m.hatsunagiItemsTitle()}</p>
			<ul>
				{#each paper.items as item (item.key)}
					<li>{ja ? item.labelJa : item.labelEn}</li>
				{/each}
			</ul>
		</div>
	</div>
	<div class="comment">
		{#if comment}
			<p>{comment}</p>
		{:else if paper.commentStatus === 'writing'}
			<p class="writing" role="status">{m.hatsunagiCommentWriting()}</p>
		{/if}
	</div>
	{#if actor}
		<footer class="by">
			<Avatar {actor} size="small" />
			<span>{m.hatsunagiTiedBy({ name: actor.displayName || actor.handle })}</span>
		</footer>
	{/if}
</article>

<style>
	.paper {
		display: grid;
		gap: 0.9rem;
		inline-size: min(100%, 360px);
		margin-inline: auto;
		padding: 0 1.1rem 1.1rem;
		border: 1px solid var(--hatsunagi-paper-edge);
		border-radius: 4px;
		background: var(--hatsunagi-paper);
		color: var(--hatsunagi-ink);
		box-shadow: 0 6px 18px rgba(60, 40, 20, 0.14);
	}
	.band {
		margin-inline: -1.1rem;
		padding: 0.45rem;
		background: var(--hatsunagi-red);
		color: var(--hatsunagi-paper);
		font-weight: 700;
		letter-spacing: 0.4em;
		text-align: center;
		font-size: 0.85rem;
	}
	.body {
		display: flex;
		gap: 1rem;
		align-items: flex-start;
		justify-content: center;
	}
	.title {
		margin: 0;
		writing-mode: vertical-rl;
		font-size: 1.35rem;
		font-weight: 800;
		letter-spacing: 0.12em;
		line-height: 1.5;
		max-block-size: 15em;
		color: var(--hatsunagi-ink);
	}
	.items {
		display: grid;
		gap: 0.4rem;
		padding-block-start: 0.2rem;
	}
	.items-head {
		margin: 0;
		font-size: 0.75rem;
		color: var(--hatsunagi-ink-muted);
	}
	.items ul {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.items li {
		padding: 0.15rem 0.6rem;
		border: 1px solid var(--hatsunagi-red);
		border-radius: 2px;
		color: var(--hatsunagi-red);
		font-weight: 700;
		font-size: 0.9rem;
		text-align: center;
	}
	.comment p {
		margin: 0;
		font-size: 0.88rem;
		line-height: 1.8;
	}
	.writing {
		color: var(--hatsunagi-ink-muted);
	}
	.by {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding-top: 0.6rem;
		border-top: 1px dashed var(--hatsunagi-paper-edge);
		font-size: 0.8rem;
		color: var(--hatsunagi-ink-muted);
	}
</style>
