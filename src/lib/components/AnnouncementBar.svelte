<script lang="ts">
	import type { Announcement } from '$lib/announcements/announcements';
	import { announcementCenter } from '$lib/announcements/center.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * 右サイドバーが無い画面の、いちばん上に出すお知らせ（UI-19）。
	 * 固定しない。固定すると、--mobile-header-h を前提にしたタブなどの位置がずれる。
	 */
	let { announcement }: { announcement: Announcement } = $props();
</script>

<aside
	class="announcement-bar"
	class:important={announcement.importance === 'important'}
	aria-label={m.announcementsTitle()}
>
	<a href={`/settings/announcements#${announcement.id}`}>
		<Icon name="megaphone" size={18} />
		<span class="copy">
			<span class="title">{announcement.title[i18n.locale]}</span>
			<span class="note"
				>{#if announcement.importance === 'important'}<span class="important-label"
						>{m.announcementImportant()}</span
					>{/if}{#if i18n.locale !== 'ja'}<span>{m.translationLabel()}</span>{/if}<span class="open"
					>{m.announcementOpen()}</span
				></span
			>
		</span>
	</a>
	<button
		type="button"
		aria-label={m.announcementSeen()}
		title={m.announcementSeen()}
		onclick={() => announcementCenter.close(announcement.id)}
		><span class="close"><Icon name="close" size={18} /></span></button
	>
</aside>

<style>
	.announcement-bar {
		display: flex;
		align-items: center;
		gap: 4px;
		padding-block: 6px;
		padding-inline: 14px 6px;
		border-block-end: 1px solid var(--line);
		background: var(--surface-1);
		font-size: 13px;
	}
	.important {
		border-color: var(--accent-strong);
		background: var(--accent-softer);
	}
	a {
		display: flex;
		flex: 1 1 auto;
		align-items: center;
		gap: 10px;
		min-inline-size: 0;
		min-block-size: 44px;
		color: var(--text);
		text-decoration: none;
	}
	a > :global(svg) {
		flex: 0 0 auto;
		color: var(--accent-strong);
	}
	.copy {
		display: grid;
		min-inline-size: 0;
		line-height: 1.45;
	}
	.title {
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.note {
		display: flex;
		flex-wrap: wrap;
		gap: 0 10px;
		color: var(--text-muted);
		font-size: 12px;
	}
	.important-label {
		color: var(--accent-strong);
		font-weight: 700;
	}
	a:hover .open {
		text-decoration: underline;
	}
	button {
		display: grid;
		flex: 0 0 auto;
		place-items: center;
		inline-size: 44px;
		block-size: 44px;
		padding: 0;
		border: 0;
		border-radius: var(--r-md);
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}
	.close {
		display: grid;
		place-items: center;
		inline-size: 32px;
		block-size: 32px;
		border: 1px solid var(--text-muted);
		border-radius: var(--r-full);
		background: var(--surface-1);
	}
	/* 既定の線は細く、地の色に紛れて見落とされる。 */
	.close :global(svg) {
		stroke-width: 2.25;
	}
	button:hover .close {
		background: var(--bg-hover);
	}
	a:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
