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
	const important = $derived(announcement.importance === 'important');
</script>

<aside class="announcement-bar" class:important aria-label={m.announcementsTitle()}>
	<a href={`/settings/announcements#${announcement.id}`}>
		<span class="bar-badge"><Icon name="megaphone" size={18} /></span>
		<span class="chip">{important ? m.announcementImportant() : m.announcementsTitle()}</span>
		<span class="copy">
			<span class="title">{announcement.title[i18n.locale]}</span>
			{#if i18n.locale !== 'ja'}<span class="translation">{m.translationLabel()}</span>{/if}
		</span>
		<span class="open">{m.announcementOpen()}</span>
	</a>
	<button
		type="button"
		class="icon-action"
		aria-label={m.announcementSeen()}
		title={m.announcementSeen()}
		onclick={() => announcementCenter.close(announcement.id)}
		><Icon name="close" size={16} /></button
	>
</aside>

<style>
	.announcement-bar {
		display: flex;
		align-items: center;
		gap: 4px;
		min-block-size: 36px;
		padding-inline: 12px 4px;
		border-inline-start: 6px solid var(--accent-strong);
		border-block-end: 1px solid var(--accent-border);
		background: var(--accent-soft);
		color: var(--text-strong);
		font-size: 13px;
	}
	.important {
		border-block-end-color: var(--accent-strong);
	}
	a {
		display: flex;
		flex: 1 1 auto;
		align-items: center;
		gap: 6px;
		min-inline-size: 0;
		min-block-size: 36px;
		color: inherit;
		text-decoration: none;
	}
	.bar-badge {
		display: grid;
		flex: 0 0 auto;
		place-items: center;
		inline-size: 24px;
		block-size: 24px;
		border-radius: 50%;
		background: var(--accent-strong);
		color: var(--surface-1);
	}
	.chip {
		flex: 0 0 auto;
		padding: 0 7px;
		border: 1px solid var(--accent-strong);
		border-radius: 999px;
		background: var(--surface-1);
		color: var(--accent-strong);
		font-size: 11px;
		font-weight: 700;
		line-height: 1.5;
	}
	.important .chip {
		background: var(--accent-strong);
		color: var(--surface-1);
	}
	.copy {
		display: grid;
		min-inline-size: 0;
		line-height: 1.3;
	}
	.title {
		font-weight: 700;
		overflow-wrap: anywhere;
	}
	.translation {
		color: var(--text-muted);
		font-size: 11px;
	}
	.open {
		flex: 0 0 auto;
		margin-inline-start: auto;
		color: var(--accent-strong);
		font-size: 12px;
	}
	a:hover .open {
		text-decoration: underline;
	}
	button {
		flex: 0 0 auto;
		inline-size: 32px;
		block-size: 32px;
		border-radius: 50%;
		color: inherit;
	}
	button:hover {
		background: var(--accent-weak);
	}
	a:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	/* バー全体がリンクなので、狭い画面では「内容を見る」を省いてタイトルに幅を回す。 */
	@media (max-width: 480px) {
		.bar-badge {
			inline-size: 20px;
			block-size: 20px;
		}
		.chip {
			padding: 0 5px;
			font-size: 10px;
		}
		.title {
			font-size: 12px;
		}
		.open {
			display: none;
		}
	}
</style>
