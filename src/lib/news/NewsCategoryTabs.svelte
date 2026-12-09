<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import { newsCategories, type NewsCategoryId } from './categories';

	let {
		active,
		onselect,
		href,
	}: {
		active: NewsCategoryId;
		/** 一覧ではその場で切り替える。 */
		onselect?: (id: NewsCategoryId) => void;
		/** 日付別ページではカテゴリごとの URL へ移る（共有・戻るでカテゴリを保つ）。 */
		href?: (id: NewsCategoryId) => string;
	} = $props();
</script>

<div class="news-category-tabs" role="tablist" aria-label={m.newsCategoriesAria()}>
	{#each newsCategories as category (category.id)}
		{#if href}
			<a
				role="tab"
				href={href(category.id)}
				aria-selected={active === category.id}
				class:active={active === category.id}
				data-sveltekit-noscroll
				data-sveltekit-replacestate>{category.label()}</a
			>
		{:else}
			<button
				type="button"
				role="tab"
				aria-selected={active === category.id}
				class:active={active === category.id}
				onclick={() => onselect?.(category.id)}>{category.label()}</button
			>
		{/if}
	{/each}
</div>

<style>
	.news-category-tabs {
		display: flex;
		overflow-x: auto;
		margin-block-end: 16px;
		border-block-end: 1px solid var(--line);
		scrollbar-width: none;
		-ms-overflow-style: none;
	}
	.news-category-tabs::-webkit-scrollbar {
		display: none;
	}
	.news-category-tabs button,
	.news-category-tabs a {
		position: relative;
		flex: 0 0 auto;
		padding: 12px;
		border: 0;
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 14px;
		font-weight: 500;
		text-decoration: none;
		transition: color 120ms ease-out;
		white-space: nowrap;
		cursor: pointer;
	}
	.news-category-tabs :is(button, a):hover,
	.news-category-tabs :is(button, a):focus-visible,
	.news-category-tabs .active {
		color: var(--accent-strong);
	}
	.news-category-tabs .active {
		font-weight: 600;
	}
	.news-category-tabs .active::after {
		content: '';
		position: absolute;
		inset-inline: 12px;
		inset-block-end: -1px;
		block-size: 3px;
		border-radius: 3px 3px 0 0;
		background: var(--accent);
	}
</style>
