<script lang="ts">
	import type { BotSpriteView } from '$lib/api/types';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import BotNowStage from './BotNowStage.svelte';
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
	<BotNowStage
		{sprite}
		{hour}
		height={STAGE}
		arcTop={ARC_TOP}
		arcBottom={ARC_BOTTOM}
		alt={m.botNowAlt({ status: label })}
	/>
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
	.bot-now-status {
		min-height: 1.5em;
		line-height: 1.5;
		margin: 6px 0 0;
		text-align: center;
		font-size: 13px;
		color: var(--text);
	}
</style>
