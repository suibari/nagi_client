<script lang="ts">
	// フィードの唯一の画面（TOP の `/` に置く）。どのタブを出すかは `?tab=<id>` だけで決まる。
	// タブ構成はユーザー設定（$lib/feed-tabs）で、/settings/feed-tabs から編集する。
	// `/global` と `/affirmation` は昔の URL の互換として残してあり、中身はここと同じ。
	// `page.url.searchParams` はプリレンダ中に読めないので、親が $oauthReady の後でだけ描く。
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import BotNowCompact from '$lib/bot-now/BotNowCompact.svelte';
	import FeedShell from '$lib/components/FeedShell.svelte';
	import BskyFeedShell from '$lib/components/bsky/BskyFeedShell.svelte';
	import FeedTabs from '$lib/components/shell/FeedTabs.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { pageRefresh } from '$lib/components/shell/nav';
	import { feedTabs } from '$lib/feed-tabs/feed-tabs.svelte';
	import { feedTabLabel, resolveFeedTab } from '$lib/feed-tabs/resolve';
	import { hashtagHref } from '$lib/tags';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { m } from '$lib/i18n/i18n.svelte';

	/** TOP のヒーローが出ているときは、FeedShell の歓迎カードを重ねて出さない。 */
	let { hideWelcome = false }: { hideWelcome?: boolean } = $props();

	let homeAuthError = $state(false);
	let shell = $state<ReturnType<typeof FeedShell>>();
	let bskyShell = $state<ReturnType<typeof BskyFeedShell>>();

	const tab = $derived(feedTabs.byId(page.url.searchParams.get('tab')) ?? feedTabs.fallback);
	const spec = $derived(
		resolveFeedTab(tab, {
			did: $session?.did,
			onAuthError: (failed) => (homeAuthError = failed),
		}),
	);

	// アカウントが変わったらキャッシュを捨てる。spec.key に DID が入っているだけでは、
	// 前のアカウントぶんのフィードがキャッシュに残り続ける。
	let lastDid: string | undefined;
	let started = false;
	$effect(() => {
		if (!$oauthReady) return;
		const did = $session?.did;
		if (started && did === lastDid) return;
		const first = !started;
		started = true;
		lastDid = did;
		if (!first) {
			shell?.reset();
			bskyShell?.reset();
		}
	});

	// ナビの「フィード」をもう一度押したときの取り直し。
	let seenRefresh = 0;
	onMount(() =>
		pageRefresh.subscribe((count) => {
			if (count === seenRefresh) return;
			seenRefresh = count;
			void (spec.bsky ? bskyShell?.refresh() : shell?.refresh());
		}),
	);
</script>

<FeedTabs activeId={tab.id} />
<!-- タブの内容の外に置き、スワイプで動かさずタブを替えても取り直さない（UI-17）。 -->
<BotNowCompact />
{#if spec.tag}
	<!-- ハッシュタグタブは閲覧専用。ミュートなどの操作はタグのページ側に置く。 -->
	<a class="feed-tab-hashtag-link" href={hashtagHref(spec.tag)}>
		<Icon name="hash" size={14} />{m.feedTabsOpenHashtag({ name: feedTabLabel(tab) })}
	</a>
{/if}
{#if spec.bsky}
	<BskyFeedShell bind:this={bskyShell} feed={spec.bsky.feed} cacheKey={spec.key} />
{:else}
	<FeedShell bind:this={shell} {spec} {homeAuthError} {hideWelcome} />
{/if}
