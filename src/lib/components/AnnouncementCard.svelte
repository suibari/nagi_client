<script lang="ts">
	import { getAnnouncementReactions } from '$lib/api/appview';
	import type { ReactionView } from '$lib/api/types';
	import type { Announcement } from '$lib/announcements/announcements';
	import { announcementCenter } from '$lib/announcements/center.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import AnnouncementReactions from './AnnouncementReactions.svelte';
	import AnnouncementText from './AnnouncementText.svelte';
	import Button from './Button.svelte';
	import Icon from './shell/Icon.svelte';

	/** 右サイドバーの検索の下に出すお知らせ（UI-19）。 */
	let { announcement }: { announcement: Announcement } = $props();

	let reactions = $state<ReactionView[]>();
	$effect(() => {
		const uri = announcement.subject?.uri;
		void $session?.did;
		reactions = undefined;
		if (!uri) return;
		let stale = false;
		getAnnouncementReactions([uri])
			.then((items) => {
				if (!stale) reactions = items.get(uri) ?? [];
			})
			// 取れなければリアクションだけを出さない。お知らせは読める。
			.catch(() => undefined);
		return () => (stale = true);
	});
</script>

<section
	class="announcement-card"
	class:important={announcement.importance === 'important'}
	aria-label={m.announcementsTitle()}
>
	<div class="heading">
		<span class="label"><Icon name="megaphone" size={15} />{m.announcementsTitle()}</span>
		<a href="/settings/announcements">{m.announcementsPast()}</a>
	</div>
	<AnnouncementText {announcement} level={2} />
	{#if announcement.subject && reactions}
		<AnnouncementReactions subject={announcement.subject} {reactions} />
	{/if}
	<Button size="sm" onclick={() => announcementCenter.close(announcement.id)}
		>{m.announcementSeen()}</Button
	>
</section>

<style>
	/* 枠・見出し・文字サイズは右サイドバーのほかの枠（BotNowContent など）とそろえる。 */
	.announcement-card {
		display: grid;
		justify-items: start;
		gap: 10px;
		min-inline-size: 0;
		padding: 14px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--bg);
		font-size: 13px;
	}
	.important {
		border-color: var(--accent-strong);
		background: var(--accent-softer);
	}
	.heading {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 4px 12px;
		inline-size: 100%;
		color: var(--text-muted);
		font-size: 11px;
	}
	.label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.heading a {
		color: inherit;
	}
	.heading a:hover {
		text-decoration: underline;
	}
</style>
