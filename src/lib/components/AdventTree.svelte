<script lang="ts">
	import type { AdventCardView, AdventOrnamentView } from '$lib/api/types';
	import {
		ADVENT_DAYS,
		ADVENT_STAR,
		TREE_BASE_Y,
		TREE_TOP_Y,
		adventSlots,
		adventLightProgress,
		garlandPath,
		litGarlandPath,
		treeHalfWidth,
		type AdventOrnamentMode,
	} from '$lib/advent/advent';
	import { HoverCard } from '$lib/card/hover.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import ActorHoverCard from './ActorHoverCard.svelte';
	import AdventOrnaments from './AdventOrnaments.svelte';

	/**
	 * 大きなクリスマスツリー。下から 1〜24 日の飾り、てっぺんは飾りを置かない星（SEASON-22）。
	 * 開いた日の飾りには選ばれた人のアバターが入り、押すとカードが開く。
	 */
	let {
		cards,
		mutedDays = [],
		unavailableDays = [],
		openedDay,
		viewerDid,
		onselect,
		ornaments = [],
		ornamentMode = 'dot',
		findMine = 0,
	}: {
		cards: AdventCardView[];
		/** ミュートした相手のカードを伏せた日。日付だけの無地の飾りにする（SEASON-03）。 */
		mutedDays?: readonly number[];
		/** 書いた人のアカウントが使えないカードの日。ミュートと同じ無地の飾りにする（SEASON-15）。 */
		unavailableDays?: readonly number[];
		openedDay: number;
		viewerDid?: string;
		onselect: (day: number) => void;
		/** みんなの飾り（SEASON-18・19）。25日より前は使わず、固定の空の枠を描く。 */
		ornaments?: readonly AdventOrnamentView[];
		ornamentMode?: AdventOrnamentMode;
		/** 増えるたびに自分の飾りを強調する。 */
		findMine?: number;
	} = $props();

	const hover = new HoverCard();
	$effect(() => () => hover.destroy());

	function openCard(event: Event, card?: AdventCardView) {
		if (card) hover.open(card.actor.did, event.currentTarget as HTMLElement);
	}

	const slots = adventSlots();
	const garland = garlandPath(slots);
	/** 日が進むにつれて増えるライトアップ（SEASON-22）。 */
	const litGarland = $derived(litGarlandPath(slots, openedDay));
	const progress = $derived(adventLightProgress(openedDay));
	const byDay = $derived(new Map(cards.map((card) => [card.day, card])));
	const isOpen = (day: number) =>
		byDay.has(day) || mutedDays.includes(day) || unavailableDays.includes(day);
	/** その日のあいだだけ大きく描く飾り（SEASON-22）。25日にはカードが無いので、みんな同じ大きさになる。 */
	const today = $derived(slots.find((slot) => slot.day === openedDay && isOpen(slot.day)));
	/** 読み込めなかったアバター。頭文字に切り替える。 */
	let failedAvatars = $state<ReadonlySet<string>>(new Set());
	const avatarFailed = (src: string) => {
		failedAvatars = new Set([...failedAvatars, src]);
	};

	/** 枝の層。上から重ねて、裾の広いもみの木にする。 */
	const LAYERS = [
		{ top: TREE_TOP_Y, bottom: 34 },
		{ top: 20, bottom: 52 },
		{ top: 34, bottom: 72 },
		{ top: 50, bottom: TREE_BASE_Y },
	];
	const layerPath = (top: number, bottom: number) => {
		const half = treeHalfWidth(bottom) + 3;
		// 裾を少し波打たせて、ただの三角にしない。
		return `M 50 ${top} L ${50 + half} ${bottom} Q 50 ${bottom + 3.5} ${50 - half} ${bottom} Z`;
	};

	const label = (day: number, card?: AdventCardView) =>
		card
			? m.adventOrnamentAria({ day, name: card.actor.displayName || card.actor.handle })
			: mutedDays.includes(day)
				? m.adventMutedOrnamentAria({ day })
				: unavailableDays.includes(day)
					? m.adventUnavailableOrnamentAria({ day })
					: day <= openedDay
						? m.adventOrnamentPreparingAria({ day })
						: m.adventOrnamentLockedAria({ day });
</script>

<div class="tree-box">
	<svg class="tree" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
		<rect class="trunk" x="45" y={TREE_BASE_Y - 1} width="10" height="7" rx="0.8" />
		{#each LAYERS as layer, index}
			<path class={`layer layer-${index}`} d={layerPath(layer.top, layer.bottom)} />
		{/each}
		<path class="garland" d={garland} vector-effect="non-scaling-stroke" />
		{#if litGarland}
			<path class="garland-lit" d={litGarland} vector-effect="non-scaling-stroke" />
		{/if}
	</svg>
	<svg
		class="star"
		class:lit={openedDay >= ADVENT_DAYS}
		style:--progress={progress}
		style:left={`${ADVENT_STAR.x}%`}
		style:top={`${ADVENT_STAR.y}%`}
		viewBox="0 0 100 100"
		aria-hidden="true"
	>
		<path
			d="M50 4 L61.8 36.2 L96 37.6 L69 58.8 L78.4 92 L50 72.6 L21.6 92 L31 58.8 L4 37.6 L38.2 36.2 Z"
		/>
	</svg>
	<AdventOrnaments
		{ornaments}
		lit={openedDay >= ADVENT_DAYS}
		mode={ornamentMode}
		{viewerDid}
		{findMine}
	/>
	{#each slots as slot (slot.day)}
		{@const card = byDay.get(slot.day)}
		{@const veiled = !card && (mutedDays.includes(slot.day) || unavailableDays.includes(slot.day))}
		{@const open = Boolean(card) || veiled}
		<button
			type="button"
			class="ornament"
			class:open
			class:veiled
			class:mine={card && card.actor.did === viewerDid}
			class:latest={slot === today}
			style:left={`${slot.x}%`}
			style:top={`${slot.y}%`}
			disabled={!open}
			aria-label={label(slot.day, card)}
			onclick={() => {
				hover.closeNow();
				onselect(slot.day);
			}}
			onmouseenter={(event) => openCard(event, card)}
			onmouseleave={hover.close}
			onfocus={(event) => openCard(event, card)}
			onblur={hover.close}
		>
			<span class="ball">
				{#if card?.actor.avatar && !failedAvatars.has(card.actor.avatar)}
					{@const src = card.actor.avatar}
					<img {src} alt="" loading="lazy" onerror={() => avatarFailed(src)} />
				{:else if card}
					<span class="initial">{(card.actor.displayName || card.actor.handle).slice(0, 1)}</span>
				{:else}
					<span class="number">{slot.day}</span>
				{/if}
			</span>
			{#if open && !veiled}<span class="tag">{slot.day}</span>{/if}
		</button>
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
	.tree-box {
		container-type: inline-size;
		position: relative;
		width: 100%;
		aspect-ratio: 4 / 5;
	}
	.tree {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.trunk {
		fill: var(--advent-red-dark);
	}
	.layer {
		fill: var(--advent-pine);
	}
	.layer-0,
	.layer-2 {
		fill: var(--advent-pine-light);
	}
	.layer-1,
	.layer-3 {
		fill: var(--advent-pine);
	}
	/* まだ灯っていない電飾。開いた日までの区間だけ、上に重ねた .garland-lit が光る。 */
	.garland {
		fill: none;
		stroke: var(--advent-gold-soft);
		stroke-width: 1.5;
		stroke-dasharray: 1 5;
		stroke-linecap: round;
		opacity: 0.3;
	}
	.garland-lit {
		fill: none;
		stroke: var(--advent-light);
		stroke-width: 2.2;
		stroke-dasharray: 1 5;
		stroke-linecap: round;
		filter: drop-shadow(0 0 1.5px var(--advent-light)) drop-shadow(0 0 4px var(--advent-glow));
		animation: twinkle 3.2s ease-in-out infinite;
	}
	@keyframes twinkle {
		50% {
			opacity: 0.7;
		}
	}

	/* 日ごとの飾りは、みんなの飾りと同じ大きさ（幅の 5%）。その日の飾りだけ大きくする（SEASON-22）。 */
	.ornament {
		position: absolute;
		width: 5cqw;
		height: 5cqw;
		padding: 0;
		border: 0;
		background: none;
		transform: translate(-50%, -50%);
		cursor: pointer;
		color: var(--advent-cream);
	}
	.ornament.latest {
		z-index: 1;
		width: 11cqw;
		height: 11cqw;
	}
	.ornament:disabled {
		cursor: default;
	}
	.ornament:focus-visible {
		outline: 0.5cqw solid var(--advent-light);
		outline-offset: 0.4cqw;
		border-radius: 50%;
	}
	.ball {
		position: relative;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: 50%;
		background: var(--advent-pine-dark);
		box-shadow: inset 0 0 0 0.3cqw var(--advent-gold);
		opacity: 0.55;
		transition: transform 160ms ease;
	}
	.open .ball {
		opacity: 1;
		background: var(--advent-red);
		box-shadow:
			inset 0 0 0 0.35cqw var(--advent-gold),
			0 0.5cqw 1cqw var(--advent-shadow);
	}
	/* 伏せた日は開いた日として押せるが、色もアバターも付けない無地の飾り。 */
	.open.veiled .ball {
		background: var(--advent-pine-dark);
	}
	.open:hover .ball {
		transform: scale(1.12);
	}
	.latest .ball {
		box-shadow:
			inset 0 0 0 0.6cqw var(--advent-gold),
			0 0 0 0.8cqw var(--advent-light),
			0 0.8cqw 1.6cqw var(--advent-shadow);
	}
	.mine .ball {
		box-shadow:
			inset 0 0 0 0.35cqw var(--advent-light),
			0 0 0 0.5cqw var(--advent-red),
			0 0.5cqw 1cqw var(--advent-shadow);
	}
	.latest.mine .ball {
		box-shadow:
			inset 0 0 0 0.6cqw var(--advent-light),
			0 0 0 0.8cqw var(--advent-red),
			0 0.8cqw 1.6cqw var(--advent-shadow);
	}
	.ball img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.number,
	.initial {
		font-size: 2.4cqw;
		font-weight: 700;
		line-height: 1;
		color: var(--advent-gold-soft);
	}
	.latest .initial {
		font-size: 4cqw;
	}
	.tag {
		position: absolute;
		z-index: 2;
		right: -1.4cqw;
		bottom: -1.2cqw;
		min-width: 3.2cqw;
		padding: 0.2cqw 0.5cqw;
		border-radius: 1cqw;
		background: var(--advent-gold);
		color: var(--advent-night-deep);
		font-size: 1.9cqw;
		font-weight: 700;
		line-height: 1.2;
	}
	.latest .tag {
		right: -1.2cqw;
		bottom: -1cqw;
		min-width: 4.6cqw;
		padding: 0.3cqw 0.8cqw;
		border-radius: 1.2cqw;
		font-size: 2.6cqw;
	}

	/* てっぺんの星は装飾だけ。25日に灯る。 */
	.star {
		position: absolute;
		width: 18cqw;
		height: 18cqw;
		transform: translate(-50%, -50%);
		fill: var(--advent-gold);
		/* 25日に近づくほど明るくする（--progress は 0〜1）。 */
		opacity: calc(0.35 + 0.65 * var(--progress, 0));
		filter: drop-shadow(0 0 calc(0.4cqw + 2.6cqw * var(--progress, 0)) var(--advent-glow));
		pointer-events: none;
	}
	.star.lit {
		opacity: 1;
		filter: drop-shadow(0 0 1cqw var(--advent-light)) drop-shadow(0 0 3cqw var(--advent-glow));
	}

	@media (prefers-reduced-motion: reduce) {
		.ball {
			transition: none;
		}
		.garland-lit {
			animation: none;
		}
	}
</style>
