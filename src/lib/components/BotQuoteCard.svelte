<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ActorView } from '$lib/api/types';
	import QuoteFrame from './QuoteFrame.svelte';

	/** botたんが話し手の引用（ニュース・ラジオ）。コメントの下に種類ごとのカードを出す。 */
	let {
		botActor,
		datetime,
		comment,
		unavailable = false,
		unavailableLabel,
		children,
	}: {
		botActor?: ActorView;
		datetime?: string;
		comment?: string;
		unavailable?: boolean;
		unavailableLabel: string;
		children: Snippet;
	} = $props();
</script>

{#if unavailable}
	<div class="unavailable">{unavailableLabel}</div>
{:else}
	<QuoteFrame
		name={botActor?.displayName ?? botActor?.handle ?? 'Botたん'}
		profileHref={botActor ? `/profile/${botActor.did}` : undefined}
		{datetime}
	>
		{#if comment}<p class="bot-comment">{comment}</p>{/if}
		{@render children()}
	</QuoteFrame>
{/if}

<style>
	.bot-comment {
		margin: 0 0 0.5rem;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.unavailable {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		min-inline-size: 0;
		max-inline-size: 100%;
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: 0.8rem;
		color: var(--text-muted);
		margin-top: 0.6rem;
	}
</style>
