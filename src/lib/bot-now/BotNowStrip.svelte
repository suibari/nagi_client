<script lang="ts">
	import type { BotSpriteView } from '$lib/api/types';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { skyGradient } from './sky';
	import { botNowStatusLabel } from './status';

	/** UI-17 の畳んだ帯の見た目。sprite が無い間は読み込み中として出す。 */
	let { sprite, hour, onExpand }: { sprite?: BotSpriteView; hour: number; onExpand: () => void } =
		$props();

	const THUMB = 64;

	const label = $derived(sprite ? botNowStatusLabel(sprite.status) : '');
	// 帯は狭いので年を省く。古い絵だと分かるよう日付は残す。
	const timeLabel = $derived(
		sprite
			? new Intl.DateTimeFormat(i18n.locale === 'ja' ? 'ja-JP' : 'en-US', {
					timeZone: 'Asia/Tokyo',
					month: 'numeric',
					day: 'numeric',
					hour: '2-digit',
					minute: '2-digit',
				}).format(new Date(sprite.updatedAt))
			: '',
	);
</script>

<button type="button" class="bot-now-strip" aria-expanded="false" onclick={onExpand}>
	<span
		class="bot-now-thumb"
		style:width="{THUMB}px"
		style:height="{THUMB}px"
		style:background={skyGradient(hour, 4)}
	>
		{#if sprite}
			<!-- 状態は隣の文字で読めるので、ボタンの名前が重複しないよう絵は飾りにする。 -->
			<img
				src={sprite.image}
				alt=""
				width={Math.round(sprite.width / 2)}
				height={Math.round(sprite.height / 2)}
			/>
		{:else}
			<Spinner size="sm" />
		{/if}
	</span>
	<span class="bot-now-strip-text">
		<span class="bot-now-strip-title"><Icon name="bot" size={12} />{m.botNowTitle()}</span>
		<span class="bot-now-strip-status">{label}</span>
	</span>
	{#if sprite}<time datetime={sprite.updatedAt}>{timeLabel}</time>{/if}
	<span class="bot-now-strip-chevron" aria-hidden="true">
		<Icon name="chevronDown" size={16} />
	</span>
</button>

<style>
	.bot-now-strip {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		padding: 6px 10px 6px 6px;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.bot-now-strip:hover {
		background: var(--bg-hover);
	}
	.bot-now-thumb {
		display: flex;
		flex: none;
		align-items: flex-end;
		justify-content: center;
		overflow: hidden;
		border-radius: 10px;
	}
	.bot-now-thumb :global(.loading-indicator) {
		align-self: center;
	}
	img {
		display: block;
		/* 半分に縮めてもドットを補間でぼかさない。 */
		image-rendering: pixelated;
	}
	.bot-now-strip-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.bot-now-strip-title {
		display: flex;
		align-items: center;
		gap: 4px;
		color: var(--text-muted);
		font-size: 11px;
	}
	.bot-now-strip-status {
		min-height: 1.4em;
		font-size: 14px;
		font-weight: 600;
		line-height: 1.4;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	time {
		flex: none;
		color: var(--text-muted);
		font-size: 11px;
	}
	.bot-now-strip-chevron {
		display: grid;
		flex: none;
		color: var(--text-muted);
	}
</style>
