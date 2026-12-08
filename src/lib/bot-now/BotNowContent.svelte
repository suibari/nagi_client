<script lang="ts">
	import type { BotSpriteView } from '$lib/api/types';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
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
	import { botNowStatusLabel } from './status';

	/**
	 * UI-14 の枠の見た目。取得は SidebarBotNow が持つ。sprite が無い間は読み込み中として出す。
	 * hour は JST の時刻（小数の時）で、空の色・太陽と月の位置・星を決める。
	 * onCollapse を渡すと見出しの行に畳むボタンを出す（フィードの帯から展開したとき、UI-17）。
	 */
	let {
		sprite,
		hour,
		onCollapse,
	}: { sprite?: BotSpriteView; hour: number; onCollapse?: () => void } = $props();

	// 絵は等倍。読み込み中もこの高さを保ち、下の枠をずらさない。
	const STAGE = 152;
	// 太陽と月が動く範囲（上端からの px）。下の方は botたんに隠れる。
	const ARC_TOP = 10;
	const ARC_BOTTOM = 104;

	const sky = $derived(skyGradient(hour));
	const stars = $derived(starOpacity(hour));
	const sun = $derived(sunPosition(hour));
	const moon = $derived(moonPosition(hour));
	const place = (body: SkyBody) => ({
		x: `${6 + body.x * 88}%`,
		y: ARC_TOP + body.y * (ARC_BOTTOM - ARC_TOP),
	});

	const label = $derived(sprite ? botNowStatusLabel(sprite.status) : '');
	const timeLabel = $derived(
		sprite
			? new Intl.DateTimeFormat(i18n.locale === 'ja' ? 'ja-JP' : 'en-US', {
					timeZone: 'Asia/Tokyo',
					dateStyle: 'long',
					timeStyle: 'short',
				}).format(new Date(sprite.updatedAt))
			: '',
	);
</script>

<section class="bot-now" aria-label={m.botNowTitle()}>
	<div class="bot-now-heading">
		<div class="bot-now-title"><Icon name="bot" size={14} /><span>{m.botNowTitle()}</span></div>
		<div class="bot-now-heading-end">
			{#if sprite}<time datetime={sprite.updatedAt}>{timeLabel}</time>{/if}
			{#if onCollapse}
				<button
					type="button"
					class="bot-now-collapse"
					aria-expanded="true"
					aria-label={m.botNowCollapse()}
					onclick={onCollapse}
				>
					<Icon name="chevronDown" size={16} />
				</button>
			{/if}
		</div>
	</div>
	<div class="bot-now-stage" style:height="{STAGE}px" style:background={sky}>
		<svg class="bot-now-sky" width="100%" height={STAGE} aria-hidden="true">
			{#if stars > 0}
				<g opacity={stars}>
					{#each STARS as star, i (i)}
						<rect
							x="{star.x * 100}%"
							y={Math.round(star.y * ARC_BOTTOM)}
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
		{#if sprite}
			<img
				src={sprite.image}
				alt={m.botNowAlt({ status: label })}
				width={sprite.width}
				height={sprite.height}
			/>
		{:else}
			<Spinner />
		{/if}
	</div>
	<!-- 読み込み中・ラベルの無い状態でも行の高さを確保し、取得後に下の枠をずらさない。 -->
	<p class="bot-now-status">{label}</p>
</section>

<style>
	/* 枠・見出し・文字サイズはラジオ・ニュースの枠（RadioContent / NewsSidebarContent）とそろえる。 */
	.bot-now {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 16px;
		padding: 14px;
		font-size: 13px;
		min-width: 0;
	}
	.bot-now-heading {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px 12px;
		margin-bottom: 6px;
	}
	.bot-now-title {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--text-muted);
		font-size: 11px;
	}
	.bot-now-heading-end {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	time {
		color: var(--text-muted);
		font-size: 11px;
	}
	.bot-now-collapse {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		margin: -6px -6px -6px 0;
		padding: 0;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}
	.bot-now-collapse :global(svg) {
		transform: rotate(180deg);
	}
	.bot-now-collapse:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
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
	.bot-now-status {
		min-height: 1.5em;
		line-height: 1.5;
		margin: 6px 0 0;
		text-align: center;
		font-size: 13px;
		color: var(--text);
	}
</style>
