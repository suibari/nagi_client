<script lang="ts">
	import type { AdventCardView, AdventOrnamentView } from '$lib/api/types';
	import {
		ADVENT_DAYS,
		ADVENT_STAR,
		TREE_BASE_Y,
		TREE_TOP_Y,
		adventSlots,
		garlandPath,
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
		onopenmine,
		onopenpresent,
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
		/** 増えるたびに自分の飾りを強調する。カードに選ばれた人は、その日の飾りが自分の飾り。 */
		findMine?: number;
		/** みんなの飾りのうち自分のものを押したとき（プレゼントを開く）。 */
		onopenmine?: () => void;
		/** ほかの人のみんなの飾りを押したとき（その人のプレゼントを開く）。 */
		onopenpresent?: (ornament: AdventOrnamentView) => void;
	} = $props();

	const hover = new HoverCard();
	$effect(() => () => hover.destroy());

	function openCard(event: Event, card?: AdventCardView) {
		if (card && card.day !== spotlightDay)
			hover.open(card.actor.did, event.currentTarget as HTMLElement);
	}

	const slots = adventSlots();
	const garland = garlandPath(slots);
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

	// 「自分の飾りを見る」（SEASON-19）。カードに選ばれた人のみんなの飾りは出さないので、
	// その人の自分の飾りは日ごとの飾りになる。強調して名前を出す（名刺は重ねない）。
	const mineDays = $derived(
		viewerDid ? cards.filter((card) => card.actor.did === viewerDid).map((card) => card.day) : [],
	);
	let dayButtons: Record<number, HTMLButtonElement> = $state({});
	let spotlightDay = $state<number | undefined>();
	let spotlightTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const day = mineDays[0];
		if (!findMine || day === undefined) return;
		hover.closeNow();
		spotlightDay = day;
		dayButtons[day]?.focus({ preventScroll: true });
		clearTimeout(spotlightTimer);
		spotlightTimer = setTimeout(() => (spotlightDay = undefined), 2600);
	});
	$effect(() => () => clearTimeout(spotlightTimer));
	const spotlightSlot = $derived(slots.find((slot) => slot.day === spotlightDay));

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
	</svg>
	<svg
		class="star"
		class:lit={openedDay >= ADVENT_DAYS}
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
		{openedDay}
		{onopenmine}
		{onopenpresent}
	/>
	{#each slots as slot (slot.day)}
		{@const card = byDay.get(slot.day)}
		{@const veiled = !card && (mutedDays.includes(slot.day) || unavailableDays.includes(slot.day))}
		{@const open = Boolean(card) || veiled}
		<button
			bind:this={dayButtons[slot.day]}
			type="button"
			class="ornament"
			class:open
			class:veiled
			class:mine={card && card.actor.did === viewerDid}
			class:latest={slot === today}
			class:spotlight={slot.day === spotlightDay}
			style:left={`${slot.x}%`}
			style:top={`${slot.y}%`}
			disabled={!open}
			aria-label={label(slot.day, card)}
			aria-describedby={slot.day === spotlightDay ? 'advent-day-mine-tip' : undefined}
			onclick={() => {
				spotlightDay = undefined;
				hover.closeNow();
				onselect(slot.day);
			}}
			onmouseenter={(event) => openCard(event, card)}
			onmouseleave={hover.close}
			onfocus={(event) => openCard(event, card)}
			onblur={() => {
				if (slot.day === spotlightDay) spotlightDay = undefined;
				hover.close();
			}}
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
	{#if spotlightSlot && byDay.get(spotlightSlot.day)}
		{@const actor = byDay.get(spotlightSlot.day)!.actor}
		<div
			id="advent-day-mine-tip"
			class={`tip tip-${spotlightSlot.x < 22 ? 'start' : spotlightSlot.x > 78 ? 'end' : 'center'}`}
			style:left={`${spotlightSlot.x}%`}
			style:top={`${spotlightSlot.y}%`}
			role="tooltip"
		>
			<span class="tip-name">{actor.displayName || actor.handle}</span>
			<span class="tip-mine">{m.adventOrnamentMineAria()}</span>
		</div>
	{/if}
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
	.garland {
		fill: none;
		stroke: var(--advent-light);
		stroke-width: 1.5;
		stroke-dasharray: 1 5;
		stroke-linecap: round;
		opacity: 0.85;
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
	/* 重なったときは自分の飾りを手前に出す。 */
	.ornament.mine {
		z-index: 2;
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

	.spotlight .ball {
		animation: spotlight 1300ms ease-in-out 2;
	}
	@keyframes spotlight {
		50% {
			transform: scale(1.45);
		}
	}
	.tip {
		position: absolute;
		z-index: 3;
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: min(70cqw, 260px);
		padding: 5px 10px;
		border-radius: 999px;
		background: var(--advent-night-deep);
		color: var(--advent-cream);
		box-shadow:
			0 0 0 1px var(--advent-gold),
			0 4px 12px var(--advent-shadow);
		font-size: 0.85rem;
		line-height: 1.2;
		white-space: nowrap;
		pointer-events: none;
		transform: translate(-50%, calc(-100% - 3.6cqw));
	}
	.tip-start {
		transform: translate(-1.5cqw, calc(-100% - 3.6cqw));
	}
	.tip-end {
		transform: translate(calc(-100% + 1.5cqw), calc(-100% - 3.6cqw));
	}
	.tip-name {
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 700;
	}
	.tip-mine {
		flex: none;
		color: var(--advent-gold-soft);
		font-size: 0.78rem;
	}

	/* てっぺんの星は装飾だけ。25日に灯る。 */
	.star {
		position: absolute;
		width: 18cqw;
		height: 18cqw;
		transform: translate(-50%, -50%);
		fill: var(--advent-gold);
		opacity: 0.6;
		filter: drop-shadow(0 0 2cqw var(--advent-glow));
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
		.spotlight .ball {
			animation: none;
			transform: scale(1.3);
		}
	}
</style>
