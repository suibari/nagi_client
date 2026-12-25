<script lang="ts">
	import type { OmikujiBoardView, OmikujiKnotView } from '$lib/api/types';
	import { HoverCard } from '$lib/card/hover.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { hideMutedOmikujiKnot } from '$lib/seasonal/omikuji';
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

	const isMuted = (did: string) => Boolean(myDid && did !== myDid && mutes.hasActor(did));
	const bySlot = $derived(
		new Map(board.knots.map((knot) => [knot.slot, hideMutedOmikujiKnot(knot, isMuted)])),
	);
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
							class:muted={knot.muted || knot.unavailable}
							data-slot={slot}
							aria-label={knot.dummy
								? m.hatsunagiSampleKnotAria()
								: knot.muted
									? m.hatsunagiMutedKnotAria()
									: knot.unavailable
										? m.hatsunagiUnavailableKnotAria()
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
							<!-- 細く折った紙を、紐にひと結びした形。 -->
							<svg class="knot" viewBox="0 0 44 56" aria-hidden="true">
								<polygon class="tail" points="14,22 21,24 12,54 5,51" />
								<polygon class="tail" points="23,24 30,22 39,51 32,54" />
								<rect class="band" x="8" y="1" width="28" height="26" rx="3" />
								<path class="fold" d="M8 22 L36 27" />
							</svg>
							{#if knot.actor}
								<span class="face"><Avatar actor={knot.actor} size="small" /></span>
							{/if}
						</button>
					{:else if reserved.has(slot)}
						<span class="slot reserved" aria-label={m.hatsunagiReservedKnotAria()}></span>
					{:else if choosing}
						<button
							type="button"
							class="slot empty"
							class:selected={selected === slot}
							aria-pressed={selected === slot}
							aria-label={m.hatsunagiEmptyKnotAria({ row: row + 1, knot: i + 1 })}
							onclick={() => onchoose?.(slot)}
						></button>
					{/if}
				</div>
			{/each}
		</div>
	{/each}
</div>

{#if hover.card && hover.anchor && !isMuted(hover.card.did)}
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
		gap: 8px;
		padding: 16px 8px 24px;
		border-radius: 16px;
		background: var(--hatsunagi-sky);
	}
	.row {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		min-block-size: 72px;
	}
	/* 注連縄のような撚った紐。結び目はこの線の上に結わえる。 */
	.rope {
		position: absolute;
		inset-inline: 0;
		top: 10px;
		height: 10px;
		border-radius: 5px;
		background: repeating-linear-gradient(
			120deg,
			var(--hatsunagi-rope) 0 7px,
			var(--hatsunagi-rope-dark) 7px 9px,
			var(--hatsunagi-wood-light) 9px 14px
		);
		box-shadow:
			inset 0 -2px 0 rgba(80, 50, 20, 0.25),
			0 2px 2px rgba(80, 50, 20, 0.18);
	}
	.cell {
		position: relative;
		display: flex;
		justify-content: center;
	}
	.slip {
		position: relative;
		display: grid;
		justify-items: center;
		inline-size: 44px;
		max-inline-size: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.knot {
		inline-size: 44px;
		max-inline-size: 100%;
		block-size: 56px;
		overflow: visible;
		filter: drop-shadow(0 2px 2px rgba(60, 40, 20, 0.18));
	}
	.band,
	.tail {
		fill: var(--hatsunagi-paper);
		stroke: var(--hatsunagi-paper-edge);
		stroke-width: 1;
	}
	.fold {
		stroke: var(--hatsunagi-paper-edge);
		stroke-width: 1;
	}
	.slip.mine .band {
		stroke: var(--hatsunagi-red);
		stroke-width: 2;
	}
	.slip.muted .band,
	.slip.muted .tail {
		fill: var(--hatsunagi-sky-deep);
	}
	/* 結び目に貼った小さな顔。紙の両端が見えるよう、結び目の中に収める。 */
	.face {
		position: absolute;
		top: 3px;
		left: 50%;
		display: grid;
		place-items: center;
		inline-size: 22px;
		block-size: 22px;
		overflow: hidden;
		border-radius: 50%;
		transform: translateX(-50%);
	}
	.face :global(.avatar) {
		inline-size: 22px;
		block-size: 22px;
		min-inline-size: 0;
		font-size: 0.625rem;
	}
	.slip:hover .knot,
	.slip:focus-visible .knot {
		transform: rotate(-4deg);
		transform-origin: 22px 12px;
	}
	.knot {
		transition: transform 150ms ease;
	}
	.slot {
		inline-size: 24px;
		block-size: 24px;
		margin-top: 3px;
		border-radius: 50%;
	}
	.slot.reserved {
		border: 1px dashed var(--hatsunagi-rope-dark);
		opacity: 0.6;
	}
	.slot.empty {
		border: 2px dashed var(--hatsunagi-rope-dark);
		background: var(--hatsunagi-paper);
		cursor: pointer;
	}
	.slot.empty:hover,
	.slot.empty:focus-visible {
		border-style: solid;
	}
	.slot.empty.selected {
		border: 2px solid var(--hatsunagi-red);
		background: var(--hatsunagi-red);
	}
	@media (prefers-reduced-motion: reduce) {
		.knot {
			transition: none;
		}
	}
</style>
