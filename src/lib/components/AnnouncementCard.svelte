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
		<span class="label"
			><span class="card-badge"><Icon name="megaphone" size={14} /></span
			>{m.announcementsTitle()}</span
		>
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
	/* ヘッダーを枠の端まで広げる。-14px と 28px は .announcement-card の padding と対、15px は枠の角丸から線の太さを引いた値。 */
	.heading {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 4px 12px;
		box-sizing: border-box;
		inline-size: calc(100% + 28px);
		margin: -14px -14px 0;
		padding: 7px 14px 7px 10px;
		border-inline-start: 6px solid var(--accent-strong);
		border-block-end: 1px solid var(--accent-border);
		border-start-start-radius: 15px;
		border-start-end-radius: 15px;
		background: var(--accent-soft);
		color: var(--text-strong);
		font-size: 11px;
	}
	.important .heading {
		border-block-end-color: var(--accent-strong);
	}
	.label {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-weight: 700;
	}
	.card-badge {
		display: grid;
		flex: 0 0 auto;
		place-items: center;
		inline-size: 20px;
		block-size: 20px;
		border-radius: 50%;
		background: var(--accent-strong);
		color: var(--surface-1);
	}
	.heading a {
		color: var(--accent-strong);
	}
	.heading a:hover {
		text-decoration: underline;
	}
</style>
