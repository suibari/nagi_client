<script lang="ts">
	import type { WrappedPersonView } from '$lib/api/types';
	import { HoverCard } from '$lib/card/hover.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { CLOUD_AVATAR_PX, layoutAvatars } from '$lib/og/cloud';
	import ActorHoverCard from '../ActorHoverCard.svelte';
	import Avatar from '../Avatar.svelte';
	import Icon from '../shell/Icon.svelte';

	/** よく関わった人（SEASON-05・13）。本人向けの応答にだけ入る。 */
	let { people, narrow }: { people: WrappedPersonView[]; narrow: boolean } = $props();

	const layout = $derived(layoutAvatars(people, narrow ? 0.9 : 1.4));
	const pct = (value: number, total: number) => `${(value / total) * 100}%`;
	const name = (person: WrappedPersonView) =>
		person.actor.displayName || person.actor.handle || person.actor.did;

	const hover = new HoverCard();
	$effect(() => () => hover.destroy());

	// ホバーの無い端末では、1回目のタップで名前と回数を出し、2回目でプロフィールへ移る。
	let tapped = $state<string>();
	const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;
	function onclick(event: MouseEvent, did: string) {
		hover.closeNow();
		if (canHover() || tapped === did) return;
		event.preventDefault();
		tapped = did;
	}
</script>

<section class="block">
	<header class="block-head">
		<h3>{m.wrappedPeopleTitle()}</h3>
		<span class="private"><Icon name="lock" size={14} />{m.wrappedOnlyYou()}</span>
	</header>
	<div class="cloud-wrap">
		<ul class="cloud" style:aspect-ratio="{layout.width} / {layout.height}">
			{#each people as person, i (person.actor.did)}
				{@const spot = layout.placed[i]}
				{@const tip = m.wrappedPersonTip({ name: name(person), count: person.count })}
				<li
					style:left={pct(spot.x, layout.width)}
					style:top={pct(spot.y, layout.height)}
					style:width={pct(spot.width, layout.width)}
					style:height={pct(spot.height, layout.height)}
					style:font-size="{(((CLOUD_AVATAR_PX[person.weight] ?? CLOUD_AVATAR_PX[1]) * 0.4) /
						layout.width) *
						100}cqw"
				>
					<a
						href="/profile/{person.actor.did}"
						class="person"
						class:tapped={tapped === person.actor.did}
						data-tip={tip}
						aria-label={tip}
						onmouseenter={(e) => hover.open(person.actor.did, e.currentTarget)}
						onmouseleave={hover.close}
						onfocus={(e) => hover.open(person.actor.did, e.currentTarget)}
						onblur={() => {
							hover.close();
							if (tapped === person.actor.did) tapped = undefined;
						}}
						onclick={(e) => onclick(e, person.actor.did)}
					>
						<Avatar actor={person.actor} />
					</a>
				</li>
			{/each}
		</ul>
	</div>
	<p class="note">{m.wrappedPeopleNote()}</p>
</section>

{#if hover.card && hover.anchor}
	<ActorHoverCard
		data={hover.card}
		anchor={hover.anchor}
		onenter={hover.keep}
		onleave={hover.close}
	/>
{/if}

<style>
	.block {
		padding: 20px 24px 24px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--surface-1);
	}
	.block-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 16px;
	}
	h3 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: var(--text-strong);
	}
	.private {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-size: 0.75rem;
		color: var(--text-faint);
	}
	.note {
		margin: 12px 0 0;
		font-size: 0.8125rem;
		color: var(--text-faint);
	}
	.cloud-wrap {
		max-width: 560px;
		margin: 0 auto;
		container-type: inline-size;
	}
	.cloud {
		position: relative;
		width: 100%;
		margin: 8px 0;
		padding: 0;
		list-style: none;
	}
	.cloud li {
		position: absolute;
	}
	/* 吹き出しを後ろに並ぶアバターより手前に出す。 */
	.cloud li:has(.person:hover, .person:focus, .person.tapped) {
		z-index: 3;
	}
	.person {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		border-radius: var(--r-full);
		transition: transform 120ms ease;
	}
	.person:hover,
	.person:focus-visible {
		transform: scale(1.06);
	}
	.person:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.person :global(.avatar) {
		width: 100%;
		height: 100%;
		font-size: inherit;
	}
	/* 回数は本人だけ。ホバー・フォーカス・1回目のタップで出す。 */
	.person:hover::after,
	.person:focus::after,
	.person.tapped::after {
		content: attr(data-tip);
		position: absolute;
		bottom: calc(100% + 4px);
		left: 50%;
		z-index: 2;
		padding: 4px 8px;
		border: 1px solid var(--line);
		border-radius: 8px;
		background: var(--surface-1);
		color: var(--text-strong);
		font-size: 0.8125rem;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		transform: translateX(-50%);
		box-shadow: 0 4px 12px rgba(20, 30, 40, 0.08);
		pointer-events: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.person {
			transition: none;
		}
	}
	@media (max-width: 520px) {
		.block {
			padding: 16px 16px 20px;
		}
	}
</style>
