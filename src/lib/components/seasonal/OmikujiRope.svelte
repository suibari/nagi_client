<script lang="ts">
	import type { OmikujiBoardView, OmikujiKnotView } from '$lib/api/types';
	import { HoverCard } from '$lib/card/hover.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import ActorHoverCard from '../ActorHoverCard.svelte';
	import Avatar from '../Avatar.svelte';

	/**
	 * 初凪の紐（SEASON-09/11）。横向きの紐を段で縦に重ね、結び目におみくじが並ぶ。
	 * choosing のときは空いている結び目を押して、結ぶ場所を選べる。
	 */
	let {
		board,
		myDid,
		choosing = false,
		selected,
		onopen,
		onchoose,
	}: {
		board: OmikujiBoardView;
		myDid?: string;
		choosing?: boolean;
		selected?: number;
		onopen: (knot: OmikujiKnotView) => void;
		onchoose?: (slot: number) => void;
	} = $props();

	const hover = new HoverCard();
	$effect(() => () => hover.destroy());

	const bySlot = $derived(new Map(board.knots.map((knot) => [knot.slot, knot])));
	const reserved = $derived(new Set(board.reservedSlots));
	const rows = $derived(
		Array.from({ length: board.rows }, (_, row) =>
			Array.from({ length: board.knotsPerRow }, (_, i) => row * board.knotsPerRow + i),
		),
	);

	function openCard(event: Event, knot: OmikujiKnotView) {
		if (knot.actor) hover.open(knot.actor.did, event.currentTarget as HTMLElement);
	}
</script>

<div class="rope-board">
	{#each rows as slots, row (row)}
		<div class="row" role="group" aria-label={m.hatsunagiRowAria({ row: row + 1 })}>
			<span class="rope" aria-hidden="true"></span>
			{#each slots as slot, i (slot)}
				{@const knot = bySlot.get(slot)}
				<div class="cell">
					{#if knot}
						<button
							type="button"
							class="slip"
							class:mine={knot.actor?.did === myDid}
							class:muted={knot.muted}
							data-slot={slot}
							aria-label={knot.muted
								? m.hatsunagiMutedKnotAria()
								: knot.actor?.did === myDid
									? m.hatsunagiMineKnotAria()
									: m.hatsunagiKnotAria({
											name: knot.actor?.displayName || knot.actor?.handle || '',
										})}
							onclick={() => {
								hover.closeNow();
								onopen(knot);
							}}
							onmouseenter={(event) => openCard(event, knot)}
							onmouseleave={hover.close}
							onfocus={(event) => openCard(event, knot)}
							onblur={hover.close}
						>
							<span class="tie" aria-hidden="true"></span>
							<span class="fold" aria-hidden="true">
								{#if knot.actor}<Avatar actor={knot.actor} size="small" />{/if}
							</span>
						</button>
					{:else if reserved.has(slot)}
						<span class="slip reserved" aria-label={m.hatsunagiReservedKnotAria()}></span>
					{:else if choosing}
						<button
							type="button"
							class="empty"
							class:selected={selected === slot}
							aria-pressed={selected === slot}
							aria-label={m.hatsunagiEmptyKnotAria({ row: row + 1, knot: i + 1 })}
							onclick={() => onchoose?.(slot)}
						></button>
					{:else}
						<span class="knot-dot" aria-hidden="true"></span>
					{/if}
				</div>
			{/each}
		</div>
	{/each}
</div>

{#if hover.card && hover.anchor}
	<ActorHoverCard
		data={hover.card}
		anchor={hover.anchor}
		onenter={hover.keep}
		onleave={hover.close}
	/>
{/if}

<style>
	.rope-board {
		display: grid;
		gap: 0.6rem;
		padding: 1rem 0.5rem 1.5rem;
		border-radius: var(--radius-m, 12px);
		background: linear-gradient(180deg, var(--hatsunagi-sky), var(--hatsunagi-sky-deep));
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		min-block-size: 6.2rem;
	}
	.rope {
		position: absolute;
		inset-inline: 0;
		top: 0.6rem;
		height: 6px;
		border-radius: 3px;
		background: repeating-linear-gradient(
			110deg,
			var(--hatsunagi-rope) 0 6px,
			var(--hatsunagi-rope-dark) 6px 9px
		);
		box-shadow: 0 2px 2px rgba(80, 50, 20, 0.2);
	}
	.cell {
		position: relative;
		display: flex;
		justify-content: center;
		padding-top: 0.4rem;
	}
	.slip {
		position: relative;
		display: grid;
		justify-items: center;
		inline-size: min(2.6rem, 90%);
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.tie {
		inline-size: 70%;
		block-size: 0.7rem;
		border-radius: 2px;
		background: var(--hatsunagi-paper);
		border: 1px solid var(--hatsunagi-paper-edge);
	}
	.fold {
		display: grid;
		place-items: center;
		inline-size: 100%;
		block-size: 4.2rem;
		margin-top: -2px;
		border: 1px solid var(--hatsunagi-paper-edge);
		border-top: 3px solid var(--hatsunagi-red);
		border-radius: 0 0 3px 3px;
		background: var(--hatsunagi-paper);
		box-shadow: 0 3px 6px rgba(60, 40, 20, 0.12);
		transition: transform 0.15s ease;
	}
	.slip:hover .fold,
	.slip:focus-visible .fold {
		transform: rotate(-3deg);
	}
	.slip.mine .fold {
		border-color: var(--hatsunagi-red);
		box-shadow: 0 0 0 2px var(--hatsunagi-red);
	}
	.slip.muted .fold {
		border-top-color: var(--hatsunagi-paper-edge);
	}
	.slip.reserved {
		cursor: default;
		opacity: 0.45;
		block-size: 4.6rem;
		border: 1px dashed var(--hatsunagi-rope-dark);
		border-radius: 3px;
	}
	.empty {
		inline-size: min(2.6rem, 90%);
		block-size: 4.6rem;
		border: 2px dashed var(--hatsunagi-rope-dark);
		border-radius: 3px;
		background: transparent;
		cursor: pointer;
	}
	.empty:hover,
	.empty:focus-visible {
		background: rgba(255, 255, 255, 0.6);
	}
	.empty.selected {
		border-style: solid;
		border-color: var(--hatsunagi-red);
		background: var(--hatsunagi-paper);
	}
	.knot-dot {
		inline-size: 8px;
		block-size: 8px;
		margin-top: 0.15rem;
		border-radius: 50%;
		background: var(--hatsunagi-rope-dark);
		opacity: 0.6;
	}
	@media (prefers-reduced-motion: reduce) {
		.fold {
			transition: none;
		}
	}
</style>
