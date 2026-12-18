<script lang="ts">
	import { notifyReauthFailure } from '$lib/oauth/reauthorize-failure';
	import type { BskyFeed } from '$lib/bsky/feed.svelte';
	import type { BskyFeedRef } from '$lib/bsky/agent';
	import { bskyFeedFor as feedFor, bskyFeeds as cache } from '$lib/feed/feed-caches';
	import Button from '$lib/components/Button.svelte';
	import type { ModerationOpts } from '@atproto/api';
	import { untrack } from 'svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import InfiniteScroll from '$lib/components/InfiniteScroll.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { getBskyThread, getModerationOpts } from '$lib/bsky/agent';
	import { bskyFeedUrl } from '$lib/bsky/links';
	import { markCrosspostPending } from '$lib/crosspost/preferences';
	import { m } from '$lib/i18n/i18n.svelte';
	import { grantedOptIns, hasBlueskyViewScope } from '$lib/optin/scope-optin';
	import { session, signIn } from '$lib/oauth/session.svelte';
	import BskyThreadUnit from './BskyThreadUnit.svelte';
	import FeedSurface from '../FeedSurface.svelte';

	/**
	 * Bluesky のフィードタブの中身。権限が無ければ Bluesky 連携の再認可へ案内する
	 * （クロスポストと同じオプトインで、スイッチは増やさない）。
	 * preview は設定画面のプレビュー用で、先頭の数件だけを出して続きを読まない。
	 */
	let {
		feed: feedRef,
		cacheKey,
		preview,
	}: { feed: BskyFeedRef; cacheKey: string; preview?: number } = $props();

	let granted = $state<boolean>();
	let moderation = $state<ModerationOpts>();
	let moderationFailed = $state(false);
	let feed = $state<BskyFeed>();
	let reauthorizing = $state(false);
	/** 再試行ボタンで増やし、下の effect をやり直させる。 */
	let attempt = $state(0);

	$effect(() => {
		void attempt;
		const did = $session?.did;
		const key = cacheKey;
		// 指し先は cacheKey に含まれている。feedRef は描画のたびに作り直される
		// オブジェクトなので、依存に入れると同じタブでも読み込み直してしまう。
		const ref = untrack(() => feedRef);
		granted = undefined;
		feed = undefined;
		if (!did) return;
		let cancelled = false;
		void (async () => {
			const ok = await hasBlueskyViewScope();
			if (cancelled) return;
			granted = ok;
			if (!ok) return;
			try {
				moderation = await getModerationOpts();
				moderationFailed = false;
			} catch (error) {
				console.warn('[BskyFeedShell] moderation preferences failed', error);
				// 本人のモデレーション設定が読めないまま出すと、隠すべき投稿が出てしまう。
				moderationFailed = true;
				return;
			}
			if (cancelled) return;
			feed = feedFor(key, ref);
		})();
		return () => {
			cancelled = true;
		};
	});

	/**
	 * フォロー中の表示設定（返信を隠すなど）で1件も残らないページが続くときの、自動の読み足し（BSKY-03）。
	 * 空のまま止めると続きを読む手段が無くなるので読み足すが、どこまでも読み続けないよう回数を区切り、
	 * その先は利用者が押して読む。
	 */
	const AUTO_EMPTY_LOADS = 3;
	let emptyLoads = $state(0);
	$effect(() => {
		void cacheKey;
		emptyLoads = 0;
	});
	function loadPast() {
		if (!items.length) emptyLoads++;
		return feed?.loadMore();
	}

	const items = $derived(
		feed ? (preview ? feed.visibleItems.slice(0, preview) : feed.visibleItems) : [],
	);

	async function reauthorize() {
		if (!$session || reauthorizing) return;
		reauthorizing = true;
		markCrosspostPending();
		try {
			await signIn($session.did, { ...(await grantedOptIns()), crosspost: true });
		} catch (cause) {
			notifyReauthFailure(cause);
		} finally {
			reauthorizing = false;
		}
	}

	/** ナビの再押下（pageRefresh）から呼ぶ。 */
	export function refresh() {
		return feed?.refresh();
	}
	/** アカウントが変わったらキャッシュごと捨てる。 */
	export function reset() {
		cache.clear();
	}
</script>

<FeedSurface
	activeKey={cacheKey}
	version={feed?.newItemsVersion ?? 0}
	ready={Boolean(feed)}
	enabled={!preview}
	canAutoRefresh={() => feedRef.kind !== 'generator' || window.scrollY <= 24}
	onrefresh={() => feed?.refresh()}
>
	<section class="timeline" aria-busy={!feed || feed.loading}>
		{#if !$session}
			<div class="state">{m.bskyFeedSignInRequired()}</div>
		{:else if granted === false}
			<div class="state bsky-permission">
				<p>{m.bskyFeedNeedsPermission()}</p>
				<Button variant="secondary" type="button" disabled={reauthorizing} onclick={reauthorize}
					>{#if reauthorizing}<Spinner inline size="sm" decorative />{/if}{reauthorizing
						? m.crosspostReauthPending()
						: m.crosspostReauthSubmit()}</Button
				>
			</div>
		{:else if moderationFailed}
			<div class="state error">
				{m.bskyFeedLoadFailed()}<button
					class="icon-action"
					type="button"
					aria-label={m.retry()}
					title={m.retry()}
					onclick={() => {
						moderationFailed = false;
						attempt++;
					}}><Icon name="refresh" size={18} /></button
				>
			</div>
		{:else if !feed || !moderation || (feed.loading && !feed.items.length)}
			<Spinner label={m.feedWaiting()} />
		{:else if feed.error && !feed.items.length}
			<div class="state error">
				{feed.error}<button
					class="icon-action"
					type="button"
					aria-label={m.retry()}
					title={m.retry()}
					onclick={() => feed?.load()}><Icon name="refresh" size={18} /></button
				>
			</div>
		{:else if !items.length && feed.hasMore && !preview}
			{#if emptyLoads < AUTO_EMPTY_LOADS || feed.loading}
				<InfiniteScroll
					hasMore={feed.hasMore}
					loading={feed.loading}
					error={feed.error}
					onload={() => loadPast()}
				/>
			{:else}
				<div class="state bsky-filtered">
					<p>{m.bskyFeedAllFiltered()}</p>
					<Button variant="secondary" type="button" onclick={() => void loadPast()}
						>{m.loadMore()}</Button
					>
				</div>
			{/if}
		{:else if !items.length}
			<div class="state">{m.bskyFeedEmpty()}</div>
		{:else}
			{#each items as thread (thread.key)}
				<BskyThreadUnit
					{thread}
					{moderation}
					loadThread={getBskyThread}
					revision={feed.revision}
					interactive={!preview}
					entering={feed.entry.keys.has(thread.key)}
					isPostEntering={(uri) => feed?.entry.uris.has(uri) ?? false}
				/>
			{/each}
			{#if !preview}
				<InfiniteScroll
					hasMore={feed.hasMore}
					loading={feed.loading}
					error={feed.error}
					onload={() => feed?.loadMore()}
				/>
				{@const feedUrl =
					feedRef.kind === 'timeline' ? 'https://bsky.app/' : bskyFeedUrl(feedRef.uri)}
				{#if feedUrl}
					<a class="bsky-feed-open" href={feedUrl} target="_blank" rel="noopener noreferrer"
						><Icon name="bluesky" size={14} />{m.bskyOpenFeedInBluesky()}</a
					>
				{/if}
			{/if}
		{/if}
	</section>
</FeedSurface>

<style>
	.bsky-permission,
	.bsky-filtered {
		display: grid;
		gap: 0.75rem;
		justify-items: center;
		text-align: center;
	}
	.bsky-permission p,
	.bsky-filtered p {
		margin: 0;
	}
	.bsky-feed-open {
		display: inline-flex;
		align-items: center;
		justify-self: center;
		gap: 4px;
		padding: 8px;
		color: var(--text-mute);
		font-size: 12px;
	}
</style>
