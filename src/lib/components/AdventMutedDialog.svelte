<script lang="ts">
	import { onMount } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * 伏せた日を押したとき。中身・名刺・元の投稿への導線は出さない。
	 * muted はミュートした相手（SEASON-03）、unavailable は書いた人のアカウントが使えない（SEASON-15）、
	 * missing はプレゼントカードの公開URLが見つからない（SEASON-21）。
	 */
	let {
		day,
		reason = 'muted',
		onclose,
	}: {
		day: number;
		reason?: 'muted' | 'unavailable' | 'missing';
		onclose: () => void;
	} = $props();
	let closeButton = $state<HTMLElement>();

	onMount(() => {
		closeButton?.focus();
	});

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') onclose();
	}
	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget) onclose();
	}
</script>

<svelte:window onkeydown={keydown} />
<div class="advent-backdrop" role="presentation" onclick={backdropClick}>
	<div class="advent-dialog" role="dialog" aria-modal="true" aria-labelledby="advent-muted-title">
		<div class="dialog-head">
			<h2 id="advent-muted-title">{m.adventDialogTitle({ day })}</h2>
			<button
				bind:this={closeButton}
				type="button"
				class="close"
				aria-label={m.close()}
				onclick={onclose}
			>
				<Icon name="close" size={20} />
			</button>
		</div>
		<p class="body">
			{reason === 'unavailable'
				? m.adventUnavailableBody()
				: reason === 'missing'
					? m.adventPresentNotFound()
					: m.adventMutedBody()}
		</p>
	</div>
</div>

<style>
	.advent-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: grid;
		place-items: center;
		padding: 16px;
		background: var(--advent-veil);
	}
	.advent-dialog {
		display: grid;
		gap: 12px;
		inline-size: min(100%, 420px);
		padding: 16px;
		border-radius: var(--radius-l);
		background: var(--advent-night);
		color: var(--advent-cream);
		box-shadow: var(--shadow-pop);
	}
	.dialog-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 700;
		color: var(--advent-gold-soft);
	}
	.close {
		display: grid;
		place-items: center;
		inline-size: 40px;
		block-size: 40px;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--advent-cream);
		cursor: pointer;
	}
	.close:hover {
		background: var(--advent-pine-dark);
	}
	.body {
		margin: 0;
		line-height: 1.7;
	}
</style>
