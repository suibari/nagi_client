<script lang="ts">
	import type { CardView } from '$lib/api/types';
	import AffirmationCard from '$lib/components/AffirmationCard.svelte';
	import CardBack from '$lib/components/CardBack.svelte';
	import CardTilt from '$lib/components/CardTilt.svelte';
	import LookCard from './LookCard.svelte';
	import { TIER_LABEL, nextOf, tierOf, totalFor, type Look, type Tier } from './look';

	/*
	 * 見栄え案のカード1枚ぶん（試作）。傾き・B案の裏返し・進化の回転をここで持ち、
	 * /dev/cards と /dev/card-look の両方から使う。
	 */
	let {
		card,
		look,
		tier,
		back = $bindable(false),
	}: { card: CardView; look: Look; tier?: Tier; back?: boolean } = $props();

	const total = $derived(totalFor(card.rarity, tier));
	const record = $derived({
		firstDate: '2026.10.03',
		total,
		next: nextOf(card.rarity, total),
		combos: ['明日への一歩'],
	});

	/*
	 * 進化の演出（#426）。カードが2回転する間に、1段下の色から今の色へ替える。
	 * 裏（A・C はカードの背、B は記録面）が見えている間に差し替えるので、色の切り替わりは見えない。
	 */
	const SPIN_MS = 1100;
	let spinning = $state(false);
	let announced = $state<Tier | undefined>();
	let override = $state<{ tier: Tier | undefined } | undefined>();
	const shownTier = $derived(override ? override.tier : tier);
	let timers: ReturnType<typeof setTimeout>[] = [];

	export function levelUp() {
		if (!tier || spinning) return;
		timers.forEach(clearTimeout);
		back = false;
		announced = undefined;
		override = { tier: tierOf(card.rarity, totalFor(card.rarity, tier) - 2) };
		spinning = true;
		timers = [
			setTimeout(() => (override = undefined), SPIN_MS * 0.4),
			setTimeout(() => {
				spinning = false;
				announced = tier;
			}, SPIN_MS),
			setTimeout(() => (announced = undefined), SPIN_MS + 2200),
		];
	}
	$effect(() => () => timers.forEach(clearTimeout));
</script>

<div class="stage" style:--spin-ms="{SPIN_MS}ms">
	<div class="spin" class:spinning>
		<div class="flip" class:back={back && look === 'b'}>
			<div class="face front" aria-hidden={back && look === 'b'}>
				<CardTilt size="full" rarity={card.rarity} interactive={!spinning}>
					{#if look === 'current'}
						<AffirmationCard {card} size="full" />
					{:else}
						<LookCard {card} {look} tier={shownTier} {record} />
					{/if}
				</CardTilt>
			</div>
			<div class="face rear" aria-hidden={!(back && look === 'b')}>
				{#if look === 'b'}
					<CardTilt size="full" interactive={back && !spinning}>
						<LookCard {card} look="b" tier={shownTier} {record} face="back" />
					</CardTilt>
				{:else}
					<div class="plain-back"><CardBack /></div>
				{/if}
			</div>
		</div>
	</div>
	{#if announced}
		<p class="announce" role="status">{TIER_LABEL[announced]}になりました</p>
	{/if}
</div>

<style>
	.stage {
		position: relative;
		display: grid;
		place-items: center;
		inline-size: min(100%, 300px);
		perspective: 1200px;
	}
	.spin,
	.flip {
		display: grid;
		inline-size: 100%;
		transform-style: preserve-3d;
	}
	.spin.spinning {
		animation: spin var(--spin-ms) cubic-bezier(0.3, 0.6, 0.25, 1);
	}
	@keyframes spin {
		from {
			transform: rotateY(0);
		}
		to {
			transform: rotateY(720deg);
		}
	}
	.flip {
		transition: transform 0.6s cubic-bezier(0.2, 0.8, 0.25, 1);
	}
	.flip.back {
		transform: rotateY(180deg);
	}
	.face {
		grid-area: 1 / 1;
		display: grid;
		place-items: center;
		backface-visibility: hidden;
	}
	.face.rear {
		transform: rotateY(180deg);
	}
	.plain-back {
		position: relative;
		inline-size: min(100%, 300px);
		aspect-ratio: 59 / 86;
		border-radius: var(--radius-s);
	}
	.announce {
		position: absolute;
		inset-block-start: 42%;
		margin: 0;
		padding: 0.35rem 0.9rem;
		border-radius: 999px;
		background: rgb(16 18 25 / 0.82);
		color: white;
		font-size: 0.9rem;
		font-weight: 700;
		animation: announce 0.35s ease-out;
		pointer-events: none;
	}
	@keyframes announce {
		from {
			opacity: 0;
			transform: scale(0.85);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin.spinning,
		.announce {
			animation: none;
		}
		.flip {
			transition: none;
		}
	}
</style>
