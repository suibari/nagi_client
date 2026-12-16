<script lang="ts">
	import { announcementBlocks } from '$lib/announcements/body';
	import InlineRuns from './InlineRuns.svelte';

	/** お知らせの本文（UI-23）。 */
	let { source }: { source: string } = $props();
	const blocks = $derived(announcementBlocks(source));
	const warningState = $state({ revealed: false });
</script>

<div class="announcement-body">
	{#each blocks as block}
		{#if block.type === 'ul'}
			<ul class:gap={block.gap}>
				{#each block.items as item}<li><InlineRuns runs={item} {warningState} /></li>{/each}
			</ul>
		{:else if block.type === 'ol'}
			<ol class:gap={block.gap} start={block.start}>
				{#each block.items as item}<li><InlineRuns runs={item} {warningState} /></li>{/each}
			</ol>
		{:else if block.type === 'rule'}
			<hr />
		{:else}
			<p class:gap={block.gap}><InlineRuns runs={block.runs} {warningState} /></p>
		{/if}
	{/each}
</div>

<style>
	.announcement-body {
		min-inline-size: 0;
		color: var(--text-sub);
		line-height: 1.7;
		overflow-wrap: anywhere;
	}
	p,
	ul,
	ol {
		margin: 0;
	}
	p {
		white-space: pre-line;
	}
	.gap {
		margin-block-start: 0.7em;
	}
	ul,
	ol {
		padding-inline-start: 1.5em;
	}
	ul {
		list-style: disc;
	}
	ol {
		list-style: decimal;
	}
	li::marker {
		color: var(--text-muted);
	}
	hr {
		margin: 0.9em 0;
		border: 0;
		border-block-start: 1px solid var(--line-strong);
	}
	hr + .gap {
		margin-block-start: 0;
	}
	.announcement-body :global(strong) {
		color: var(--text);
		font-weight: 700;
	}
	.announcement-body :global(a) {
		color: var(--accent-strong);
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
</style>
