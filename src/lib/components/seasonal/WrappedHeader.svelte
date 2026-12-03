<script lang="ts">
	import type { WrappedView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { formatWrappedDate } from '$lib/seasonal/wrapped';
	import Avatar from '../Avatar.svelte';

	let { view, owner }: { view: WrappedView; owner: boolean } = $props();
	const name = $derived(view.actor.displayName || view.actor.handle);
</script>

<header class="head">
	<Avatar actor={view.actor} size="large" />
	<div>
		<h2>
			{owner ? m.wrappedTitle({ year: view.year }) : m.wrappedTitleOf({ name, year: view.year })}
		</h2>
		{#if view.from && view.to}
			<p class="period">
				{m.wrappedPeriod({
					from: formatWrappedDate(view.from, i18n.locale),
					to: formatWrappedDate(view.to, i18n.locale),
				})}
			</p>
		{/if}
		<p class="lead">{m.wrappedDescription()}</p>
	</div>
</header>

<style>
	.head {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 8px 0 4px;
	}
	h2 {
		margin: 0;
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1.3;
		color: var(--text-strong);
	}
	.period {
		margin: 4px 0 0;
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-muted);
	}
	.lead {
		margin: 4px 0 0;
		font-size: 0.875rem;
		color: var(--text-muted);
	}
</style>
