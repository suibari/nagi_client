<script lang="ts">
	import { observeSignupCta, onSignupCtaClick } from '$lib/analytics/signup-cta.svelte';
	import { feedKey, type Feed } from '$lib/feed/feed.svelte';
	import type { FeedTabSpec } from '$lib/feed-tabs/resolve';
	import { nagiFeedFor as feedFor, nagiFeeds as cache } from '$lib/feed/feed-caches';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { followPostedScroll } from '$lib/feed/post-follow.svelte';
	import { revealLow } from '$lib/feed/resume-scroll';
	import { postedSignal } from '$lib/feed/posted-signal.svelte';
	import { startVisiblePolling } from '$lib/polling';
	import { announceArrivals } from '$lib/sound/sound.svelte';
	import ThreadUnit from './ThreadUnit.svelte';
	import InfiniteScroll from './InfiniteScroll.svelte';
	import Icon from './shell/Icon.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import GuestPostSection from './GuestPostSection.svelte';
	import FeedSurface from './FeedSurface.svelte';
	import HomeListGuide from './HomeListGuide.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';

	/**
	 * フィード1本の描画。タブ（ホーム/グローバル/カスタム/ハッシュタグ/検索）はすべて
	 * これに spec を渡すだけで、取得経路の違いは resolveFeedTab が吸収する。
	 *
	 * spec.key ごとに Feed インスタンスをキャッシュするので、タブを行き来しても
	 * 読み込み位置とスクロール位置が残る（profile ページと同じ作り）。
	 */
	let {
		spec,
		homeAuthError = false,
		hideWelcome = false,
	}: { spec: FeedTabSpec; homeAuthError?: boolean; hideWelcome?: boolean } = $props();

	// 生成は副作用（load を走らせる）なので $derived には置かない。
	let feed = $state<Feed>(untrack(() => feedFor(spec)));
	let shownKey = untrack(() => spec.key);

	$effect(() => {
		if (spec.key === shownKey) return;
		shownKey = spec.key;
		feed = feedFor(spec);
	});
	// 表示中にミュートした場合（タグのメニューなど）も、その場で取り直す。
	let seenMutesVersion = untrack(() => mutes.version);
	$effect(() => {
		if (mutes.version === seenMutesVersion) return;
		seenMutesVersion = mutes.version;
		feed = feedFor(spec);
	});
	// ホームを見ながらリストを変えたときは、読んでいる位置を保ったまま新しい分を取り込む。
	let seenHomeListVersion = untrack(() => privateList.version);
	$effect(() => {
		if (privateList.version === seenHomeListVersion) return;
		seenHomeListVersion = privateList.version;
		if (spec.showHomeListGuide) void feed.refresh();
	});
	onMount(() =>
		startVisiblePolling(() => void feed.refresh().then(announceArrivals), 3_000, {
			when: () => feed.hasOptimistic() || feed.hasRecentPostFor($session?.did),
		}),
	);

	// 投稿直後の画面追従。楽観カード → 確定カードで DOM が入れ替わるので、
	// 並びが変わるたびに追従先を引き直す。
	followPostedScroll(() => feed.visibleItems);

	// ポストモーダルからの投稿を拾う。楽観投稿は optimisticPosts が既に反映しているので、
	// ここはサーバー側の確定データ（botたんの返信予定など）へ寄せるための更新。
	let seenPosted = untrack(() => postedSignal.count);
	$effect(() => {
		if (postedSignal.count === seenPosted) return;
		seenPosted = postedSignal.count;
		void feed.refresh();
	});

	// FEED-13/14: 見えたカードで最新の既読を進め、区切り線と「前回の続きへ」を出す。
	let continueStatus = $state<'idle' | 'loading' | 'failed'>('idle');
	let continueFeed: Feed | undefined;
	// 境目が最初から見えているときにボタンが一瞬出て消えないよう、最初の判定を待つ。
	let seenChecked = $state(false);
	$effect(() => {
		if (feed === continueFeed) return;
		continueFeed = feed;
		continueStatus = 'idle';
		seenChecked = typeof IntersectionObserver === 'undefined';
	});
	const showContinue = $derived(
		feed.resumable &&
			!feed.continueReached &&
			feed.items.length > 0 &&
			seenChecked &&
			feed.continueTarget($session?.did) !== null,
	);
	const dividerBefore = $derived(feed.readDividerBefore($session?.did));
	let timeline = $state<HTMLElement>();
	let seenObserver: IntersectionObserver | undefined;
	function seenEntry(entry: IntersectionObserverEntry) {
		if (!entry.isIntersecting) return;
		const viewport = entry.rootBounds?.height ?? window.innerHeight;
		// 画面に収まらない長い会話カードも、画面の半分以上を占めれば読んだとみなす。
		if (entry.intersectionRatio < 0.5 && entry.intersectionRect.height < viewport / 2) return;
		const key = (entry.target as HTMLElement).dataset.feedKey;
		const item = feed.items.find((candidate) => feedKey(candidate) === key);
		if (item) feed.markSeen(item);
	}
	const observeSeen: Attachment<HTMLElement> = (node) => {
		if (typeof IntersectionObserver === 'undefined') return;
		seenObserver ??= new IntersectionObserver(
			(entries) => {
				entries.forEach(seenEntry);
				seenChecked = true;
			},
			{
				threshold: [0, 0.25, 0.5, 0.75, 1],
			},
		);
		seenObserver.observe(node);
		return () => seenObserver?.unobserve(node);
	};
	onMount(() => () => seenObserver?.disconnect());
	async function continueReading() {
		if (continueStatus === 'loading') return;
		const current = feed;
		continueStatus = 'loading';
		const target = await current.loadUntilContinue();
		if (feed !== current) return;
		if (!target) {
			continueStatus = 'failed';
			return;
		}
		continueStatus = 'idle';
		current.continueReached = true;
		await tick();
		// 線があればそれを、なければ（一覧の終わりまで読み残しのとき）飛び先のカードを下の方に出す。
		// 非表示のカード（中身を描かないもの）は飛ばして、ひとつ上の描かれたカードを使う。
		let entry = timeline?.querySelector<HTMLElement>(
			`[data-feed-key="${CSS.escape(feedKey(target))}"]`,
		);
		while (entry && !entry.firstElementChild)
			entry = entry.previousElementSibling as HTMLElement | null;
		const anchor = timeline?.querySelector('.feed-read-divider') ?? entry?.firstElementChild;
		if (anchor) revealLow(anchor);
	}

	/** 削除は今見ているタブだけでなく、キャッシュしている全タブへ伝播させる。 */
	export function removeEverywhere(uri: string) {
		// 隣のタブの覗き見で、表示中のフィードがキャッシュから外れていることがある。
		for (const cached of new Set([...cache.values(), feed])) cached.removePost(uri);
	}
	/** 現在のタブを取り直す。ナビの再タップ（pageRefresh）から呼ぶ。 */
	export function refresh() {
		return feed.refresh();
	}
	/**
	 * アカウントが変わったらキャッシュごと捨てる（本人向けフィードが混ざらないように）。
	 * spec.key には DID が入っているので、捨てたあと自然に取り直される。
	 */
	export function reset() {
		cache.clear();
		shownKey = spec.key;
		feed = feedFor(spec);
	}
</script>

<FeedSurface activeKey={spec.key} version={feed.newItemsVersion} onrefresh={() => feed.refresh()}>
	{#if spec.showGuestHero && !$session}
		{#if !hideWelcome}
			<aside class="welcome">
				<div>
					<strong>{m.welcomeTitle()}</strong><span>{m.welcomeBody()}</span>
					<a class="welcome-about" href="/about">{m.welcomeAboutLink()} →</a>
				</div>
				<a onclick={onSignupCtaClick} {@attach observeSignupCta} href="/login">{m.joinCta()}</a>
			</aside>
		{/if}
		<!-- 歓迎カードを必ずタブ直下に置き、その次に端末保存スレッドを通常フィードと同じ列で並べる。 -->
		<GuestPostSection botActor={feed.botActor} />
	{/if}
	{#if spec.showHomeListGuide}<HomeListGuide botDid={feed.botActor?.did} />{/if}
	<section class="timeline" aria-busy={feed.loading} bind:this={timeline}>
		{#if feed.loading && !feed.visibleItems.length}
			<Spinner label={m.feedWaiting()} />
		{:else if feed.error && !feed.visibleItems.length}
			<div class="state error">
				{feed.error}<button
					class="icon-action"
					type="button"
					aria-label={m.retry()}
					title={m.retry()}
					onclick={() => feed.load()}><Icon name="refresh" size={18} /></button
				>
				{#if spec.handleHomeAuthError && homeAuthError}<a class="welcome-about" href="/login"
						>{m.homeFeedRefreshPermissions()}</a
					>{/if}
			</div>
		{:else if !feed.visibleItems.length}
			<div class="state">{spec.empty()}</div>
		{:else}
			{#if continueStatus === 'failed'}
				<p class="feed-continue-status" role="status">{m.feedContinueNotFound()}</p>
			{:else if showContinue}
				<button
					class="feed-continue"
					type="button"
					disabled={continueStatus === 'loading'}
					aria-busy={continueStatus === 'loading'}
					onclick={continueReading}
					><span aria-hidden="true">↓</span><span>{m.feedContinue()}</span></button
				>
			{/if}
			{#each feed.visibleItems as item (item.conversation?.threadRootUri ?? item.uri)}
				{#if dividerBefore === feedKey(item)}
					<div class="feed-read-divider" role="separator" aria-label={m.feedReadDivider()}>
						<span>{m.feedReadDivider()}</span>
					</div>
				{/if}
				<div
					class="feed-entry"
					data-feed-key={feedKey(item)}
					{@attach spec.readPoint ? observeSeen : undefined}
				>
					<ThreadUnit
						{item}
						entering={feed.isEntering(item)}
						isPostEntering={(uri) => feed.isPostEntering(uri)}
						botActor={feed.botActor}
						ondeleted={(uri) => removeEverywhere(uri)}
						onposted={() => void feed.refresh()}
					/>
				</div>
			{/each}
			<InfiniteScroll
				hasMore={feed.hasMore}
				loading={feed.loading}
				error={feed.error}
				onload={() => feed.loadMore()}
			/>
		{/if}
	</section>
</FeedSurface>

<style>
	.feed-entry {
		display: grid;
		min-width: 0;
	}
	/* 中身を描かないカード（非表示の投稿）で、グリッドの間隔だけが残らないようにする。 */
	.feed-entry:not(:has(*)) {
		display: none;
	}
	.feed-continue {
		justify-self: center;
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 8px 14px;
		border: 1px solid var(--accent-border);
		border-radius: var(--r-full);
		background: var(--bg-raised);
		color: var(--accent-strong);
		font-size: 13px;
		font-weight: 800;
		cursor: pointer;
	}
	.feed-continue:hover:not(:disabled) {
		background: var(--bg-hover);
	}
	.feed-continue:disabled {
		cursor: progress;
		opacity: 0.7;
	}
	.feed-continue:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.feed-continue-status {
		justify-self: center;
		margin: 0;
		color: var(--text-muted);
		font-size: 13px;
	}
	.feed-read-divider {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 700;
	}
	.feed-read-divider::before,
	.feed-read-divider::after {
		content: '';
		flex: 1;
		border-top: 1px solid var(--line);
	}
</style>
