<script lang="ts">
	import type { LinkCardDraft } from '$lib/atproto/records';
	import Button from '$lib/components/Button.svelte';
	import LinkCard from '$lib/components/LinkCard.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import type { NewsPick } from './news-pick.svelte';

	let {
		pick,
		card,
		disabled = false,
		reauthorizing = false,
		onreauthorize,
	}: {
		pick: NewsPick;
		/** ニュースにしたリンクカード。見出しと画像はここから出す（プレビューの画像は配信元の URL）。 */
		card?: LinkCardDraft;
		disabled?: boolean;
		reauthorizing?: boolean;
		onreauthorize?: () => void;
	} = $props();

	let view = $derived.by(() => {
		const uri = pick.preview?.url ?? card?.uri ?? pick.url ?? '';
		return {
			uri,
			title: pick.preview?.title ?? card?.title ?? uri,
			description: pick.preview?.sourceName ?? card?.description,
			...(card?.previewUrl ? { thumb: card.previewUrl } : {}),
		};
	});
</script>

{#if pick.active || pick.error}
	<div class="composer-news">
		{#if pick.active}
			<p class="composer-news-label">{m.newsPickToggle()}</p>
			{#if pick.pending}
				<p class="composer-news-status" role="status" aria-live="polite">{m.newsPickLoading()}</p>
			{:else}
				<div class="composer-news-preview">
					<LinkCard card={view} />
					<button
						type="button"
						class="composer-news-remove"
						{disabled}
						aria-label={m.newsPickRemove()}
						title={m.newsPickRemove()}
						onclick={() => pick.disable()}>×</button
					>
				</div>
				<p class="composer-news-hint">{m.newsPickToggleHint()}</p>
			{/if}
		{/if}
		{#if pick.error}
			<p class="composer-news-error error" role="alert">{pick.error}</p>
			{#if pick.failure === 'permission' && onreauthorize}
				<Button size="sm" disabled={reauthorizing} onclick={onreauthorize}>
					{m.newsRefreshPermissions()}
				</Button>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.composer-news {
		margin: 10px 0;
	}
	.composer-news-label {
		margin: 0 0 4px;
		color: var(--text-sub);
		font-size: 12px;
		font-weight: 600;
	}
	.composer-news-status,
	.composer-news-hint {
		margin: 4px 0 0;
		color: var(--text-muted);
		font-size: 12px;
	}
	.composer-news-preview {
		position: relative;
		padding-right: 40px;
	}
	.composer-news-remove {
		position: absolute;
		top: 4px;
		right: 0;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: var(--r-sm);
		background: transparent;
		color: var(--text-sub);
		font-size: 20px;
		line-height: 1;
		cursor: pointer;
	}
	.composer-news-remove:hover {
		color: var(--text);
		background: var(--surface-2);
	}
	.composer-news-error {
		margin: 4px 0;
		font-size: 12px;
	}
</style>
