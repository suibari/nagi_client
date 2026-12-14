<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { BotSpriteView } from '$lib/api/types';
	import Spinner from '$lib/components/Spinner.svelte';
	import {
		MOON_PIXELS,
		MOON_SIZE,
		STARS,
		SUN_PIXELS,
		SUN_SIZE,
		moonPosition,
		skyGradient,
		starOpacity,
		sunPosition,
		type SkyBody,
	} from './sky';
	import { PARTICLE_SIZE, RAIN, SNOW, particleProgress, weatherEffect } from './weather';

	/**
	 * いまのbotたんのシーン（UI-15 の空と、下端にそろえたドット絵）。枠（UI-14）と帯（UI-17）で共有する。
	 * hour は JST の時刻（小数の時）。arcTop〜arcBottom は太陽と月が動く範囲（上端からの px）。
	 * sprite が無い間はスピナーを出し、height を保つ。children はシーンの上に重ねる操作（UI-18）。
	 */
	let {
		sprite,
		hour,
		height,
		arcTop,
		arcBottom,
		scale = 1,
		alt,
		children,
	}: {
		sprite?: BotSpriteView;
		hour: number;
		height: number;
		arcTop: number;
		arcBottom: number;
		scale?: number;
		alt: string;
		children?: Snippet;
	} = $props();

	const effect = $derived(weatherEffect(sprite?.weather));
	// UI-15: 雨・雪では曇り空にして、太陽・月・星は雲に隠す。
	const sky = $derived(skyGradient(hour, 8, Boolean(effect)));
	const stars = $derived(effect ? 0 : starOpacity(hour));
	const sun = $derived(effect ? null : sunPosition(hour));
	const moon = $derived(effect ? null : moonPosition(hour));
	// 粒が上端の外から下端の外まで落ちる距離。整数にして、steps() で1pxずつ進ませる。
	const fall = $derived(Math.round(height) + 8);
	const place = (body: SkyBody) => ({
		x: `${6 + body.x * 88}%`,
		y: arcTop + body.y * (arcBottom - arcTop),
	});
</script>

<div class="bot-now-stage" style:height="{height}px" style:background={sky}>
	<svg class="bot-now-sky" width="100%" {height} aria-hidden="true">
		{#if stars > 0}
			<g opacity={stars}>
				{#each STARS as star, i (i)}
					<rect
						x="{star.x * 100}%"
						y={Math.round(star.y * arcBottom)}
						width={star.size}
						height={star.size}
						fill={star.bright ? '#ffffff' : '#c9d6ff'}
					/>
				{/each}
			</g>
		{/if}
		{#if moon}
			{@const at = place(moon)}
			<svg x={at.x} y={Math.round(at.y)} overflow="visible">
				<g transform="translate({-Math.floor(MOON_SIZE / 2)} {-Math.floor(MOON_SIZE / 2)})">
					{#each MOON_PIXELS as p, i (i)}<rect
							x={p.x}
							y={p.y}
							width="1"
							height="1"
							fill={p.color}
						/>{/each}
				</g>
			</svg>
		{/if}
		{#if sun}
			{@const at = place(sun)}
			<svg x={at.x} y={Math.round(at.y)} overflow="visible">
				<g transform="translate({-Math.floor(SUN_SIZE / 2)} {-Math.floor(SUN_SIZE / 2)})">
					{#each SUN_PIXELS as p, i (i)}<rect
							x={p.x}
							y={p.y}
							width="1"
							height="1"
							fill={p.color}
						/>{/each}
				</g>
			</svg>
		{/if}
	</svg>
	{#if effect}
		<div
			class="bot-now-weather {effect}"
			style:--fall="{fall}px"
			style:--steps={fall}
			style:--width="{PARTICLE_SIZE[effect].width}px"
			style:--height="{PARTICLE_SIZE[effect].height}px"
			aria-hidden="true"
		>
			{#each effect === 'rain' ? RAIN : SNOW as p, i (i)}
				<span
					style:left="{(p.x * 100).toFixed(2)}%"
					style:animation-duration="{p.duration.toFixed(2)}s"
					style:animation-delay="{p.delay.toFixed(2)}s"
					style:--at={particleProgress(p).toFixed(3)}
					style:--drift={p.drift}
				></span>
			{/each}
		</div>
	{/if}
	{#if sprite}
		<img
			src={sprite.image}
			{alt}
			width={Math.round(sprite.width * scale)}
			height={Math.round(sprite.height * scale)}
		/>
	{:else}
		<Spinner />
	{/if}
	{@render children?.()}
</div>

<style>
	.bot-now-stage {
		position: relative;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		overflow: hidden;
		border-radius: 10px;
	}
	.bot-now-sky {
		position: absolute;
		inset: 0;
		/* 太陽・月・星は1px の四角で描くので、縁をぼかさない。 */
		shape-rendering: crispEdges;
	}
	.bot-now-weather {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.bot-now-weather span {
		position: absolute;
		top: -8px;
		width: var(--width);
		height: var(--height);
		animation-iteration-count: infinite;
	}
	.rain span {
		background: rgb(255 255 255 / 0.9);
		animation-name: bot-now-rain;
		/* 1pxずつ進めて、ドット絵の粒が半端な位置でにじまないようにする。 */
		animation-timing-function: steps(var(--steps));
	}
	.snow span {
		background: #ffffff;
		animation-name: bot-now-snow;
		animation-timing-function: linear;
	}
	@keyframes bot-now-rain {
		to {
			transform: translateY(var(--fall));
		}
	}
	@keyframes bot-now-snow {
		25% {
			transform: translate(calc(var(--drift) * 3px), calc(var(--fall) * 0.25));
		}
		50% {
			transform: translate(0, calc(var(--fall) * 0.5));
		}
		75% {
			transform: translate(calc(var(--drift) * -3px), calc(var(--fall) * 0.75));
		}
		to {
			transform: translate(0, var(--fall));
		}
	}
	@media (prefers-reduced-motion: reduce) {
		/* 動かさず、空に散らばった位置で止めて天気だけを伝える。 */
		.bot-now-weather span {
			animation: none;
			transform: translateY(calc(var(--fall) * var(--at)));
		}
	}
	.bot-now-stage :global(.loading-indicator) {
		position: relative;
		align-self: center;
	}
	img {
		position: relative;
		display: block;
		/* 高解像度の画面で拡大されても補間でぼかさない。 */
		image-rendering: pixelated;
	}
</style>
