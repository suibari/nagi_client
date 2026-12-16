<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Announcement } from '$lib/announcements/announcements';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import Icon from './shell/Icon.svelte';

	/** お知らせの題・本文・リンク。英語表示では用意した英訳を出し、自動翻訳だと示す（UI-21）。 */
	let { announcement, level, meta }: { announcement: Announcement; level: 2 | 3; meta?: Snippet } =
		$props();

	const locale = $derived(i18n.locale);
	const translated = $derived(locale !== 'ja');
	let originalOpen = $state(false);
</script>

<div class="announcement-text">
	{#if announcement.importance === 'important' || meta}
		<div class="meta">
			{#if announcement.importance === 'important'}
				<span class="important">{m.announcementImportant()}</span>
			{/if}
			{@render meta?.()}
		</div>
	{/if}
	<svelte:element this={`h${level}`} class="title">{announcement.title[locale]}</svelte:element>
	<p class="body">{announcement.body[locale]}</p>
	{#if announcement.links.length}
		<ul>
			{#each announcement.links as link (link.href)}
				{@const external = !link.href.startsWith('/')}
				<li>
					<a
						href={link.href}
						target={external ? '_blank' : undefined}
						rel={external ? 'noopener noreferrer' : undefined}
						>{link.label[locale]}{#if external}<Icon name="external" size={13} />{/if}</a
					>
				</li>
			{/each}
		</ul>
	{/if}
	{#if translated}
		<p class="translation">
			<span>{m.translationLabel()}</span>
			<button
				type="button"
				aria-expanded={originalOpen}
				onclick={() => (originalOpen = !originalOpen)}
				>{originalOpen ? m.hideOriginalText() : m.showOriginalText()}</button
			>
		</p>
		{#if originalOpen}
			<div class="original" lang="ja">
				<p class="title">{announcement.title.ja}</p>
				<p class="body">{announcement.body.ja}</p>
			</div>
		{/if}
	{/if}
</div>

<style>
	.announcement-text {
		display: grid;
		gap: 6px;
		min-inline-size: 0;
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.important {
		padding: 1px 8px;
		border-radius: var(--r-full);
		background: var(--accent-soft);
		color: var(--accent-strong);
		font-weight: 700;
	}
	.title {
		margin: 0;
		color: var(--text);
		font-size: 1em;
		font-weight: 700;
		line-height: 1.5;
	}
	.body {
		margin: 0;
		color: var(--text-sub);
		line-height: 1.7;
		white-space: pre-line;
	}
	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 16px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	a {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--accent-strong);
		font-weight: 700;
	}
	.translation {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 12px;
		margin: 0;
		color: var(--text-muted);
		font-size: 0.75rem;
	}
	.translation button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-strong);
		font-size: inherit;
	}
	.translation button:hover,
	a:hover {
		text-decoration: underline;
	}
	.original {
		display: grid;
		gap: 6px;
		padding-block-start: 8px;
		border-block-start: 1px solid var(--line);
	}
</style>
