<script lang="ts">
	import type { HomeDigest, HomeDigestItem, HomeDigestSection } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import Button from '$lib/components/Button.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { postHref } from '$lib/feed/post-follow.svelte';
	import { digestExcerpt } from './excerpt';
	import { homeDigest } from './home-digest.svelte';

	/** おるすばんbotたんのまとめ（FEED-33・FEED-34）。右ペインとホームフィードの上で同じものを出す。 */
	let {
		digest,
		variant = 'sidebar',
	}: {
		digest: HomeDigest;
		variant?: 'sidebar' | 'feed';
	} = $props();

	const sectionLabel: Record<Exclude<HomeDigestSection, 'main'>, () => string> = {
		diary: () => m.homeDigestSectionDiary(),
		creative: () => m.homeDigestSectionCreative(),
	};
	const dateLabel = $derived(
		new Intl.DateTimeFormat(i18n.locale === 'ja' ? 'ja-JP' : 'en-US', {
			timeZone: 'Asia/Tokyo',
			month: 'short',
			day: 'numeric',
			hour: 'numeric',
			minute: '2-digit',
		}).format(new Date(digest.coveredUntil)),
	);
	/** 右ペインの出ない幅では先頭の3件まで（FEED-36）。 */
	const FEED_VISIBLE_ITEMS = 3;
	let expanded = $state(false);
	const visibleItems = $derived(
		variant === 'feed' && !expanded ? digest.items.slice(0, FEED_VISIBLE_ITEMS) : digest.items,
	);
	const hiddenCount = $derived(digest.items.length - visibleItems.length);
	/** botたんの1文は日本語だけ。英語の表示では今の形（本文の書き出し）だけにする（FEED-35）。 */
	const summaryOf = (item: HomeDigestItem) => (i18n.locale === 'ja' ? item.summary : undefined);
	const author = (item: HomeDigestItem) => item.post?.author ?? item.author;
	const name = (item: HomeDigestItem) => {
		const actor = author(item);
		return actor?.displayName || actor?.handle || '';
	};
</script>

<section
	class="home-digest"
	class:home-digest-feed={variant === 'feed'}
	aria-labelledby="home-digest-title-{variant}"
	data-testid="home-digest-{variant}"
>
	<div class="home-digest-heading">
		<div class="home-digest-title">
			<Icon name="bot" size={14} /><span id="home-digest-title-{variant}"
				>{m.homeDigestTitle()}</span
			>
		</div>
		<time datetime={digest.coveredUntil}>{dateLabel}</time>
	</div>
	<p class="home-digest-lead">{m.homeDigestLead()}</p>
	{#if homeDigest.replaced}<p class="home-digest-note" role="status">
			{m.homeDigestReplaced()}
		</p>{/if}
	<ul class="home-digest-items">
		{#each visibleItems as item (item.uri)}
			{@const actor = author(item)}
			<li>
				{#if item.heavy || !item.post}
					<!-- 重い話は本文を出さず、作者への入口だけにする（FEED-33）。 -->
					<a class="home-digest-item" href={actor ? `/profile/${actor.did}` : postHref(item.uri)}>
						<Avatar {actor} size="small" />
						<span class="home-digest-body">
							<span class="home-digest-meta"><strong>{name(item)}</strong></span>
							{#if summaryOf(item)}<span class="home-digest-summary">{summaryOf(item)}</span>{/if}
							<span class="home-digest-text muted">{m.homeDigestHeavy()}</span>
						</span>
					</a>
				{:else}
					{@const excerpt = digestExcerpt(item.post)}
					<a class="home-digest-item" href={postHref(item.uri)}>
						<Avatar {actor} size="small" />
						<span class="home-digest-body">
							<span class="home-digest-meta">
								<strong>{name(item)}</strong>
								{#if item.section !== 'main'}<span class="home-digest-chip"
										>{sectionLabel[item.section]()}</span
									>{/if}
							</span>
							{#if summaryOf(item)}<span class="home-digest-summary">{summaryOf(item)}</span>{/if}
							<!-- 1文があっても本文の書き出しは残す（FEED-35）。 -->
							{#if excerpt.text}<span
									class="home-digest-text"
									class:home-digest-excerpt={!!summaryOf(item)}
									>{excerpt.text}{excerpt.masked ? '…' : ''}</span
								>{/if}
							{#if excerpt.masked}<span class="home-digest-text muted">{m.homeDigestMasked()}</span
								>{/if}
							{#if item.postCount > 1}<span class="home-digest-more"
									>{m.homeDigestMore({ count: item.postCount - 1 })}</span
								>{/if}
						</span>
					</a>
				{/if}
			</li>
		{/each}
	</ul>
	{#if hiddenCount > 0}<button
			type="button"
			class="home-digest-expand"
			onclick={() => (expanded = true)}>{m.homeDigestShowRest({ count: hiddenCount })}</button
		>{/if}
	<div class="home-digest-actions">
		<Button
			variant="primary"
			size="sm"
			type="button"
			disabled={homeDigest.acking}
			onclick={() => void homeDigest.ack()}>{m.homeDigestAck()}</Button
		>
	</div>
	{#if homeDigest.ackFailed}<p class="error" role="alert">{m.homeDigestAckFailed()}</p>{/if}
</section>

<style>
	.home-digest {
		background: var(--bg);
		border: 1px solid var(--line);
		border-radius: 16px;
		padding: 14px;
		font-size: 13px;
		min-width: 0;
	}
	/* ホームの案内（HomeListGuide）と同じ幅・角丸で、フィードの先頭に置く。 */
	.home-digest-feed {
		margin: 0 0 16px;
		border-radius: var(--r-md);
	}
	.home-digest-heading {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 8px 12px;
	}
	.home-digest-title {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--text-muted);
		font-size: 11px;
	}
	time {
		color: var(--text-muted);
		font-size: 11px;
		margin-left: auto;
	}
	.home-digest-lead,
	.home-digest-note {
		margin: 8px 0 4px;
		line-height: 1.6;
	}
	.home-digest-note {
		color: var(--text-muted);
		font-size: 12px;
	}
	.home-digest-summary {
		display: block;
		line-height: 1.6;
	}
	.home-digest-excerpt {
		color: var(--text-muted);
		font-size: 12px;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.home-digest-expand {
		display: block;
		margin: 4px 0 0;
		padding: 6px 0;
		background: none;
		border: 0;
		color: var(--accent-strong);
		font: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.home-digest-items {
		list-style: none;
		margin: 6px 0 0;
		padding: 0;
		display: grid;
		gap: 2px;
	}
	.home-digest-item {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		padding: 8px 6px;
		border-radius: 10px;
		color: inherit;
		text-decoration: none;
		min-width: 0;
	}
	.home-digest-item:hover,
	.home-digest-item:focus-visible {
		background: var(--bg-hover);
	}
	.home-digest-body {
		display: grid;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}
	.home-digest-meta {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}
	.home-digest-meta strong {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: 13px;
	}
	.home-digest-chip {
		flex: none;
		border: 1px solid var(--line);
		border-radius: 999px;
		padding: 0 7px;
		font-size: 10.5px;
		line-height: 1.6;
		color: var(--text-muted);
	}
	.home-digest-text {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
		line-height: 1.55;
	}
	.muted,
	.home-digest-more {
		color: var(--text-muted);
		font-size: 12px;
	}
	.home-digest-actions {
		display: flex;
		justify-content: flex-end;
		margin-top: 8px;
	}
</style>
