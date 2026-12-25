<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import Icon from '../shell/Icon.svelte';

	/** 公開前のプレビューを見ていることを伝える帯（SEASON-28）。どのイベントでも同じものを出す。 */
</script>

<p class="season-preview-banner" role="status">
	<Icon name="lock" size={16} />
	<span>{m.seasonPreviewBanner()}</span>
</p>

<style>
	.season-preview-banner {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin: 0;
		padding: 0.6rem 0.85rem;
		border: 1px dashed var(--accent-border);
		border-radius: var(--radius-m, 12px);
		background: var(--accent-softer);
		color: var(--text);
		font-size: 0.85rem;
		line-height: 1.6;
		justify-self: stretch;
		text-align: start;
	}
	.season-preview-banner :global(svg) {
		flex: none;
		color: var(--accent-strong);
	}
</style>
