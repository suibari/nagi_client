<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { getAnnouncementReactions } from '$lib/api/appview';
	import type { ReactionView } from '$lib/api/types';
	import { announcementCenter } from '$lib/announcements/center.svelte';
	import Button from '$lib/components/Button.svelte';
	import AnnouncementReactions from '$lib/components/AnnouncementReactions.svelte';
	import AnnouncementText from '$lib/components/AnnouncementText.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';

	const items = $derived($oauthReady ? announcementCenter.past : []);
	const uris = $derived(items.flatMap((item) => (item.subject ? [item.subject.uri] : [])));
	const urisKey = $derived(uris.join('\n'));
	let reactions = $state(new Map<string, ReactionView[]>());

	$effect(() => {
		const targets = urisKey ? urisKey.split('\n') : [];
		void $session?.did;
		reactions = new Map();
		if (!targets.length) return;
		let stale = false;
		getAnnouncementReactions(targets)
			.then((loaded) => {
				if (!stale) reactions = loaded;
			})
			.catch(() => undefined);
		return () => (stale = true);
	});

	// 一覧は認証の復元後に描くので、ブラウザの標準の移動では間に合わない。
	$effect(() => {
		const id = page.url.hash.slice(1);
		if (!id || !items.some((item) => item.id === id)) return;
		void tick().then(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
	});

	/** ボタンが消えてもキーボードの位置を失わないよう、閉じたお知らせへ移す。 */
	function markSeen(id: string) {
		announcementCenter.close(id);
		document.getElementById(id)?.focus({ preventScroll: true });
	}

	let retrying = $state(false);
	async function retry() {
		retrying = true;
		await announcementCenter.load();
		retrying = false;
	}

	const date = (value: string) =>
		new Intl.DateTimeFormat(i18n.locale, {
			year: 'numeric',
			month: 'long',
			day: 'numeric',
			timeZone: 'Asia/Tokyo',
		}).format(new Date(value));
</script>

<SettingsPage title={m.announcementsTitle()} description={m.announcementsDescription()}>
	{#if !$oauthReady || announcementCenter.status === 'loading'}
		<p class="empty" role="status">{m.loading()}</p>
	{:else if announcementCenter.status === 'failed'}
		<div class="failed" role="alert">
			<p>{m.loadFailed()}</p>
			<Button size="sm" onclick={retry} disabled={retrying}>{m.retry()}</Button>
		</div>
	{:else if !items.length}
		<p class="empty">{m.announcementsEmpty()}</p>
	{/if}
	<div class="announcements">
		{#each items as item (item.id)}
			<article id={item.id} tabindex="-1">
				<AnnouncementText announcement={item} level={2}>
					{#snippet meta()}<time datetime={item.publishedAt}>{date(item.publishedAt)}</time
						>{/snippet}
				</AnnouncementText>
				{#if item.subject && reactions.has(item.subject.uri)}
					<AnnouncementReactions
						subject={item.subject}
						reactions={reactions.get(item.subject.uri) ?? []}
					/>
				{/if}
				{#if announcementCenter.isUnread(item.id)}
					<Button size="sm" onclick={() => markSeen(item.id)}>{m.announcementSeen()}</Button>
				{/if}
			</article>
		{/each}
	</div>
</SettingsPage>

<style>
	.announcements {
		display: grid;
		gap: 12px;
	}
	article {
		display: grid;
		justify-items: start;
		gap: 10px;
		min-inline-size: 0;
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-1);
		scroll-margin-block-start: 16px;
	}
	@media (max-width: 767px) {
		article {
			scroll-margin-block-start: calc(var(--mobile-header-h) + 12px);
		}
	}
	.failed {
		display: grid;
		justify-items: start;
		gap: 10px;
	}
	.empty,
	.failed p {
		color: var(--text-muted);
	}
</style>
