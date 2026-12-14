<script lang="ts">
	import type { AdventOrnamentView } from '$lib/api/types';
	import { ADVENT_ORNAMENT_SOCKETS, type AdventOrnamentMode } from '$lib/advent/advent';
	import { m } from '$lib/i18n/i18n.svelte';

	/**
	 * みんなの飾り（SEASON-18・19）。AdventTree の木の箱の中に重ねる層。
	 * 受け取った「座標と人のリスト」をそのまま描くだけにしてあり、人数が増えたら同じデータを
	 * Canvas に描く形へ差し替えられる。
	 */
	let {
		ornaments,
		lit,
		mode,
		viewerDid,
		findMine = 0,
		avoid,
	}: {
		ornaments: readonly AdventOrnamentView[];
		/** 25日 0:00 を過ぎたか。過ぎる前は固定の空の枠だけを描く。 */
		lit: boolean;
		mode: AdventOrnamentMode;
		viewerDid?: string;
		/** 増えるたびに自分の飾りを強調して名前を出す（「自分の飾りを見る」）。 */
		findMine?: number;
		/** その日だけ大きく描く日ごとの飾りの中心（%）。重なる空の枠は描かない。 */
		avoid?: { x: number; y: number };
	} = $props();

	/** 大きな飾り（幅の 11%）の半径と縁取り、空の枠（3.4%）の半径に余白を足した距離。縦は 1.25 倍。 */
	const covered = (socket: { x: number; y: number }) =>
		avoid !== undefined &&
		Math.hypot(socket.x / 10 - avoid.x, (socket.y / 10 - avoid.y) * 1.25) < 5.5 + 0.8 + 1.7 + 1;

	let active = $state<number | undefined>();
	let spotlight = $state(false);
	let failedAvatars = $state<ReadonlySet<string>>(new Set());
	let buttons: HTMLButtonElement[] = $state([]);

	const mineIndex = $derived(
		viewerDid ? ornaments.findIndex((o) => o.actor?.did === viewerDid) : -1,
	);
	const activeOrnament = $derived(active === undefined ? undefined : ornaments[active]);
	const nameOf = (o: AdventOrnamentView) => o.actor?.displayName || o.actor?.handle || '';

	let spotlightTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		if (!findMine || mineIndex < 0) return;
		active = mineIndex;
		spotlight = true;
		buttons[mineIndex]?.focus({ preventScroll: true });
		clearTimeout(spotlightTimer);
		spotlightTimer = setTimeout(() => (spotlight = false), 2600);
	});
	$effect(() => () => clearTimeout(spotlightTimer));

	/** 下から順に灯る。上ほど遅らせ、同じ高さでも少しずつずらす。 */
	const delay = (o: AdventOrnamentView) => `${Math.round((1000 - o.y) * 0.9 + (o.x % 97))}ms`;
	/** 名前の吹き出しを、箱の端で外にはみ出させない。 */
	const align = (o: AdventOrnamentView) => (o.x < 220 ? 'start' : o.x > 780 ? 'end' : 'center');

	/**
	 * タップでは mouseenter・focus・click が続けて届くので、押す前に開いていたかで開け閉めを決める。
	 * マウスはホバーで開いているので、押しても閉じない。
	 */
	let pressed: { type: string; before: number | undefined } | undefined;
	function press(event: PointerEvent) {
		pressed = { type: event.pointerType, before: active };
	}
	function toggle(index: number) {
		const { type, before } = pressed ?? { type: 'keyboard', before: active };
		pressed = undefined;
		active = type === 'mouse' || before !== index ? index : undefined;
	}
	function enter(event: PointerEvent, index: number) {
		if (event.pointerType === 'mouse') active = index;
	}
	function leave(index: number) {
		if (active === index && !spotlight) active = undefined;
	}
</script>

{#if !lit}
	{#each ADVENT_ORNAMENT_SOCKETS as socket, index (index)}
		<span
			class="socket"
			class:covered={covered(socket)}
			style:left={`${socket.x / 10}%`}
			style:top={`${socket.y / 10}%`}
			aria-hidden="true"
		></span>
	{/each}
{:else}
	<div class="layer" role="group" aria-label={m.adventOrnamentsGroupAria()}>
		{#each ornaments as ornament, index (`${ornament.x}:${ornament.y}:${index}`)}
			{@const actor = ornament.actor}
			{@const mine = Boolean(actor && actor.did === viewerDid)}
			{@const face = actor && (mine || mode === 'avatar')}
			{#if actor}
				<button
					bind:this={buttons[index]}
					type="button"
					class="ornament"
					class:face
					class:dot={!face}
					class:mine
					class:spotlight={mine && spotlight}
					style:left={`${ornament.x / 10}%`}
					style:top={`${ornament.y / 10}%`}
					style:--delay={delay(ornament)}
					aria-label={mine
						? m.adventOrnamentMineAria()
						: m.adventPersonOrnamentAria({ name: nameOf(ornament) })}
					aria-describedby={active === index ? 'advent-ornament-tip' : undefined}
					onpointerdown={press}
					onclick={() => toggle(index)}
					onpointerenter={(event) => enter(event, index)}
					onpointerleave={(event) => event.pointerType === 'mouse' && leave(index)}
					onfocus={() => (active = index)}
					onblur={() => leave(index)}
				>
					{#if face}
						<span class="ball">
							{#if actor.avatar && !failedAvatars.has(actor.avatar)}
								{@const src = actor.avatar}
								<img
									{src}
									alt=""
									loading="lazy"
									onerror={() => (failedAvatars = new Set([...failedAvatars, src]))}
								/>
							{:else}
								<span class="initial">{nameOf(ornament).slice(0, 1)}</span>
							{/if}
						</span>
					{:else}
						<span class="light"></span>
					{/if}
				</button>
			{:else}
				<span
					class="ornament dot quiet"
					style:left={`${ornament.x / 10}%`}
					style:top={`${ornament.y / 10}%`}
					style:--delay={delay(ornament)}
					aria-hidden="true"><span class="light"></span></span
				>
			{/if}
		{/each}
	</div>
	{#if activeOrnament?.actor}
		{@const actor = activeOrnament.actor}
		<div
			id="advent-ornament-tip"
			class={`tip tip-${align(activeOrnament)}`}
			style:left={`${activeOrnament.x / 10}%`}
			style:top={`${activeOrnament.y / 10}%`}
			role="tooltip"
		>
			{#if actor.avatar && !failedAvatars.has(actor.avatar)}
				<img src={actor.avatar} alt="" />
			{/if}
			<span class="tip-name">{nameOf(activeOrnament)}</span>
			{#if actor.did === viewerDid}<span class="tip-mine">{m.adventOrnamentMineAria()}</span>{/if}
		</div>
	{/if}
{/if}

<style>
	.socket,
	.ornament {
		position: absolute;
		transform: translate(-50%, -50%);
	}
	/* 25日より前の空の枠。人数によらず同じ数だけ描く。 */
	.socket {
		width: 3.4cqw;
		height: 3.4cqw;
		border-radius: 50%;
		border: 0.35cqw dashed var(--advent-gold-soft);
		opacity: 0.4;
	}
	.socket.covered {
		visibility: hidden;
	}
	.layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.ornament {
		z-index: 0;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		color: var(--advent-cream);
		pointer-events: auto;
		cursor: pointer;
		animation: light-up 700ms ease-out both;
		animation-delay: var(--delay);
	}
	.ornament.quiet {
		pointer-events: none;
		cursor: default;
	}
	.ornament:focus-visible {
		outline: 0.5cqw solid var(--advent-light);
		outline-offset: 0.3cqw;
		border-radius: 50%;
	}
	/* 日ごとの飾りと同じ大きさ（SEASON-22）。 */
	.face {
		width: 5cqw;
		height: 5cqw;
	}
	/* 光の点は押しやすいよう、見た目より広い当たり判定を持つ。 */
	.dot {
		width: 3.6cqw;
		height: 3.6cqw;
	}
	.ball {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: 50%;
		background: var(--advent-pine-dark);
		box-shadow:
			0 0 0 0.3cqw var(--advent-gold),
			0 0 1.4cqw var(--advent-glow);
		transition: transform 160ms ease;
	}
	.ornament:hover .ball {
		transform: scale(1.12);
	}
	.ball img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.initial {
		font-size: 2.4cqw;
		font-weight: 700;
		color: var(--advent-gold-soft);
	}
	.light {
		width: 1.6cqw;
		height: 1.6cqw;
		border-radius: 50%;
		background: var(--advent-light);
		box-shadow:
			0 0 0.8cqw var(--advent-light),
			0 0 2cqw var(--advent-glow);
		transition: transform 160ms ease;
	}
	.ornament:hover .light,
	.ornament:focus-visible .light {
		transform: scale(1.5);
	}
	/* 自分の飾りは人数によらずアバターで、大きさは同じまま縁取りで光らせる。 */
	.mine {
		z-index: 1;
	}
	.mine .ball {
		box-shadow:
			0 0 0 0.4cqw var(--advent-light),
			0 0 0 0.8cqw var(--advent-red),
			0 0 2.6cqw 0.6cqw var(--advent-glow);
	}
	.spotlight .ball {
		animation: spotlight 1300ms ease-in-out 2;
	}

	.tip {
		position: absolute;
		z-index: 3;
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: min(70cqw, 260px);
		padding: 5px 10px 5px 5px;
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
	.tip img {
		width: 24px;
		height: 24px;
		border-radius: 50%;
		object-fit: cover;
		flex: none;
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

	@keyframes light-up {
		from {
			opacity: 0;
			filter: brightness(2.2);
		}
		60% {
			opacity: 1;
		}
		to {
			opacity: 1;
			filter: none;
		}
	}
	@keyframes spotlight {
		50% {
			transform: scale(1.45);
			box-shadow:
				0 0 0 0.4cqw var(--advent-light),
				0 0 0 1.2cqw var(--advent-red),
				0 0 5cqw 2cqw var(--advent-light);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ornament {
			animation: none;
		}
		.spotlight .ball {
			animation: none;
			transform: scale(1.3);
		}
		.ball,
		.light {
			transition: none;
		}
	}
</style>
