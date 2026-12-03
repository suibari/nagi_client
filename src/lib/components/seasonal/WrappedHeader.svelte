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
		gap: 0.9rem;
		padding: 1.2rem 1.1rem;
		border-radius: var(--radius-m, 12px);
		background: linear-gradient(145deg, var(--accent-softer), var(--decorative-accent-soft));
	}
	h2 {
		margin: 0;
		font-size: 1.2rem;
		color: var(--text-strong);
	}
	.period,
	.lead {
		margin: 0.2rem 0 0;
		font-size: 0.82rem;
		color: var(--text-muted);
	}
</style>
