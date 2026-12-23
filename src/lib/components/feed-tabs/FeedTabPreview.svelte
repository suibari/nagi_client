<script lang="ts">
	import { errorTextMessage } from '$lib/errors/failure-message';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import ThreadUnit from '$lib/components/ThreadUnit.svelte';
	import FeedTabBar from '$lib/components/shell/FeedTabBar.svelte';
	import BskyFeedShell from '$lib/components/bsky/BskyFeedShell.svelte';
	import { Feed } from '$lib/feed/feed.svelte';
	import { resolveFeedTab } from '$lib/feed-tabs/resolve';
	import type { FeedTab } from '$lib/feed-tabs/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';

	/**
	 * 設定中のタブ構成がフィードでどう見えるか。上は実物と同じマークアップのタブバー
	 * （押しても遷移せず、下のプレビュー対象が変わるだけ）、下は選択中タブの実データ。
	 */
	let { tabs }: { tabs: FeedTab[] } = $props();

	const PREVIEW_COUNT = 3;

	let selectedId = $state<string>();
	const selected = $derived(tabs.find((tab) => tab.id === selectedId) ?? tabs[0]);

	// プレビューで取得したフィードは使い回す。タブを行き来するたびに叩かない。
	const feeds = new Map<string, Feed>();
	let feed = $state<Feed>();
	// Bluesky のフィードは Nagi の Feed では読まないので、プレビューも BskyFeedShell に任せる。
	const selectedSpec = $derived(
		selected ? resolveFeedTab(selected, { did: $session?.did }) : undefined,
	);

	$effect(() => {
		const tab = selected;
		if (!tab || selectedSpec?.bsky) {
			feed = undefined;
			return;
		}
		// ウォーターマークは渡さない。設定画面を開いただけで各フィードが既読になる。
		const spec = resolveFeedTab(tab, { did: $session?.did });
		const existing = feeds.get(spec.key);
		if (existing) {
			feed = existing;
			return;
		}
		const created = new Feed(spec.fetcher, spec.optimisticFilter);
		feeds.set(spec.key, created);
		feed = created;
		void created.load();
	});
</script>

<div class="feed-tab-preview">
	<p class="feed-tab-preview-label">{m.feedTabsPreview()}</p>
	<div aria-hidden="true">
		<FeedTabBar {tabs} current={selected?.id} onselect={(tab) => (selectedId = tab.id)} />
	</div>
	<div class="feed-tab-preview-body">
		{#if selectedSpec?.bsky}
			<BskyFeedShell
				feed={selectedSpec.bsky.feed}
				cacheKey={selectedSpec.key}
				preview={PREVIEW_COUNT}
			/>
		{:else if !feed || (feed.loading && !feed.items.length)}
			<Spinner />
		{:else if feed.error && !feed.items.length}
			<div class="state error">
				<span role="alert">{errorTextMessage(feed.error)}</span>
				<ServiceStatusLink failure={feed.error} />
			</div>
		{:else if !feed.items.length}
			<p class="state">{m.feedTabsPreviewEmpty()}</p>
		{:else}
			{#each feed.items.slice(0, PREVIEW_COUNT) as item (item.conversation?.threadRootUri ?? item.uri)}
				<ThreadUnit {item} botActor={feed.botActor} />
			{/each}
		{/if}
	</div>
</div>
