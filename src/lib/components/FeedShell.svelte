<script lang="ts">
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import FeedLoadError from './FeedLoadError.svelte';
	import { observeSignupCta, onSignupCtaClick } from '$lib/analytics/signup-cta.svelte';
	import { feedKey, type Feed, type GapDirection } from '$lib/feed/feed.svelte';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { NAGI_SERVER } from '$lib/errors/failure-server';
	import type { FeedTabSpec } from '$lib/feed-tabs/resolve';
	import { nagiFeedFor as feedFor, nagiFeeds as cache } from '$lib/feed/feed-caches';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { followPostedScroll } from '$lib/feed/post-follow.svelte';
	import { revealLow, visibleBand } from '$lib/feed/resume-scroll';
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
	import HomeDigestContent from '$lib/home-digest/HomeDigestContent.svelte';
	import { homeDigest, requestHomeDigestRefresh } from '$lib/home-digest/home-digest.svelte';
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
	// ホームタブが表示されたら、おるすばんbotたんを取り直す（FEED-33。スロットルは取得側）。
	let homeShown = false;
	$effect(() => {
		const shown = Boolean(spec.showHomeListGuide);
		if (shown && !homeShown) requestHomeDigestRefresh('home-tab');
		homeShown = shown;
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
	// 案内の状態は Feed が持つ（タブを切り替えて戻っても保つ）。
	let gapError = $state<ErrorText>('');
	let continueFeed: Feed | undefined;
	let destroyed = false;
	onMount(() => () => (destroyed = true));
	// 境目が最初から見えているときにボタンが一瞬出て消えないよう、最初の判定を待つ。
	let seenChecked = $state(false);
	$effect(() => {
		if (feed === continueFeed) return;
		continueFeed = feed;
		seenChecked = typeof IntersectionObserver === 'undefined';
	});
	const showContinue = $derived(
		feed.resumable &&
			(feed.continuePhase === 'offered' || feed.continuePhase === 'loading') &&
			feed.items.length > 0 &&
			seenChecked &&
			feed.continueTarget($session?.did) !== null,
	);
	const showContinueFailure = $derived(feed.continuePhase === 'failed');
	const dividerBefore = $derived(feed.readDividerBefore($session?.did));
	let timeline = $state<HTMLElement>();
	let seenObserver: IntersectionObserver | undefined;
	/**
	 * カードごとに、前回の通知で「見た」の条件を満たしていたか。監視し始めた最初の通知では
	 * 値が無いので、先頭のカードが最初から見えていたことを「戻った」と数えずに済む（FEED-14）。
	 */
	const metBefore = new WeakMap<Element, boolean>();
	/** 一覧の先頭のカード（中身を描かないカードを除く）のキー。楽観表示は items に入らない。 */
	function topKey() {
		for (const item of feed.items) {
			const key = feedKey(item);
			if (entryOf(key)?.firstElementChild) return key;
		}
	}
	function seenEntry(entry: IntersectionObserverEntry) {
		const viewport = entry.rootBounds?.height ?? window.innerHeight;
		// 画面に収まらない長い会話カードも、画面の半分以上を占めれば読んだとみなす。
		const met =
			entry.isIntersecting &&
			(entry.intersectionRatio >= 0.5 || entry.intersectionRect.height >= viewport / 2);
		const before = metBefore.get(entry.target);
		metBefore.set(entry.target, met);
		if (!met) return;
		const key = (entry.target as HTMLElement).dataset.feedKey;
		const item = feed.items.find((candidate) => feedKey(candidate) === key);
		if (!item) return;
		// 到達の後に先頭のカードが見えている範囲に入ったら完了（案B）。
		if (before === false && key === topKey()) feed.reachTop();
		feed.markSeen(item);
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
		return () => {
			seenObserver?.unobserve(node);
			metBefore.delete(node);
		};
	};
	onMount(() => () => seenObserver?.disconnect());
	const entryOf = (key: string) =>
		timeline?.querySelector<HTMLElement>(`[data-feed-key="${CSS.escape(key)}"]`) ?? undefined;
	/** 非表示のカード（中身を描かないもの）は飛ばして、ひとつ上の描かれたカードを使う。 */
	function drawnEntry(key: string) {
		let entry: Element | null | undefined = entryOf(key);
		while (entry && !entry.firstElementChild) entry = entry.previousElementSibling;
		return entry?.firstElementChild ?? undefined;
	}
	async function continueReading() {
		const current = feed;
		if (current.continuePhase === 'loading') return;
		let target;
		try {
			target = await current.continueToReadPoint();
		} catch (error) {
			current.continueError = describeFailure(error, m.feedContinueLead(), {
				server: NAGI_SERVER,
			});
			return;
		}
		// 取得の間にタブを切り替えた・離れたら移動しない。案内中のまま、次に押せばその場で移る。
		if (feed !== current || destroyed) return;
		current.arrive();
		await tick();
		// 線があればそれを、なければ（境目より古いカードが無いとき）最も古いカードを下の方に出す。
		const last = target ?? current.items.at(-1);
		const anchor =
			timeline?.querySelector('.feed-read-divider') ?? (last && drawnEntry(feedKey(last)));
		if (anchor) revealLow(anchor);
	}
	/** 失敗の後の「読み込めたところへ移動」（FEED-31）。 */
	async function moveToLoaded() {
		const oldest = feed.moveToOldestLoaded();
		if (!oldest) return;
		await tick();
		const anchor = drawnEntry(feedKey(oldest));
		if (anchor) revealLow(anchor);
	}
	/**
	 * あいだが見えている範囲の上半分にあれば、利用者はその下から上へ読んでいるので移った区間の上へ、
	 * 下半分なら上から読み下ろしているので先頭の区間の下へ足す。
	 */
	function gapDirection(node: Element | null | undefined): GapDirection {
		if (!node) return 'newer';
		const rect = node.getBoundingClientRect();
		return rect.top + rect.height / 2 < window.innerHeight / 2 ? 'newer' : 'older';
	}
	const gapNode = () => timeline?.querySelector('.feed-gap');
	const inView = (node: Element | null | undefined) => {
		const rect = node?.getBoundingClientRect();
		return Boolean(rect && rect.bottom > 0 && rect.top < window.innerHeight);
	};
	async function fillGap() {
		const current = feed;
		const gap = current.gap;
		if (!gap || gap.loading) return;
		const direction = gapDirection(gapNode());
		// 上へ読むときは、あいだのすぐ下のカードの画面上の位置を保つ。iOSのSafariは
		// overflow-anchor に頼れないので、足した後に測り直して戻す。
		// 測るのは取得を始めたときではなく書き換える直前。待つあいだに利用者が先頭などへ
		// スクロールしていれば、そこから戻さない。カードが見えている範囲より下にあれば、
		// 足しても見ている範囲は動かないので合わせない。
		let anchor: HTMLElement | undefined;
		let before = 0;
		const measure = () => {
			anchor = direction === 'newer' ? entryOf(gap.belowKey) : undefined;
			const rect = anchor?.getBoundingClientRect();
			if (!rect) return;
			before = rect.top;
			if (before >= visibleBand(rect.left + rect.width / 2).bottom) anchor = undefined;
		};
		gapError = '';
		let changed = false;
		try {
			changed = await current.fillGap(direction, measure);
		} catch (error) {
			if (feed === current)
				gapError = describeFailure(error, m.feedGapLead(), { server: NAGI_SERVER });
			return;
		}
		if (feed !== current) return;
		await tick();
		if (anchor?.isConnected) {
			const delta = anchor.getBoundingClientRect().top - before;
			if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: 'instant' });
		}
		// 足しても、あいだがまだ見えていれば続けて読む。
		if (changed && inView(gapNode())) void fillGap();
	}
	const observeGap: Attachment<HTMLElement> = (node) => {
		if (typeof IntersectionObserver === 'undefined') return;
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting) && !feed.gap?.failed) void fillGap();
		});
		observer.observe(node);
		return () => observer.disconnect();
	};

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
	<!-- FEED-33: 右ペインが無い幅では、ホームの「前回の続きへ」の上に出す。 -->
	{#if spec.showHomeListGuide && homeDigest.digest}
		<div class="home-digest-narrow">
			<HomeDigestContent digest={homeDigest.digest} variant="feed" />
		</div>
	{/if}
	<section class="timeline" aria-busy={feed.loading} bind:this={timeline}>
		{#if feed.loading && !feed.visibleItems.length}
			<Spinner label={m.feedWaiting()} />
		{:else if feed.error && !feed.visibleItems.length}
			<FeedLoadError error={feed.error} onretry={() => feed.load()}
				>{#if spec.handleHomeAuthError && homeAuthError}<a class="welcome-about" href="/login"
						>{m.homeFeedRefreshPermissions()}</a
					>{/if}</FeedLoadError
			>
		{:else if !feed.visibleItems.length}
			<div class="state">{spec.empty()}</div>
		{:else}
			{#if showContinueFailure}
				<div class="feed-continue-failed">
					<p role="alert">{errorTextMessage(feed.continueError)}</p>
					<ServiceStatusLink failure={feed.continueError} />
					<div class="feed-continue-actions">
						<button type="button" onclick={continueReading}>{m.retry()}</button>
						<button type="button" onclick={moveToLoaded}>{m.feedContinueMoveToLoaded()}</button>
						<button type="button" onclick={() => feed.dismissContinue()}>{m.close()}</button>
					</div>
				</div>
			{:else if showContinue}
				<div class="feed-continue-bar">
					<button
						class="feed-continue"
						type="button"
						disabled={feed.continuePhase === 'loading'}
						aria-busy={feed.continuePhase === 'loading'}
						onclick={continueReading}
						><span aria-hidden="true">↓</span><span>{m.feedContinue()}</span></button
					>
					<button
						class="feed-continue-dismiss"
						type="button"
						aria-label={m.feedContinueDismiss()}
						title={m.feedContinueDismiss()}
						onclick={() => feed.dismissContinue()}><Icon name="close" size={16} /></button
					>
				</div>
			{/if}
			{#each feed.visibleItems as item (item.conversation?.threadRootUri ?? item.uri)}
				{#if feed.gap?.belowKey === feedKey(item)}
					<div class="feed-gap" {@attach observeGap}>
						{#if feed.gap.failed && gapError}
							<p role="alert">{errorTextMessage(gapError)}</p>
							<ServiceStatusLink failure={gapError} />
							<button type="button" onclick={fillGap}>{m.retry()}</button>
						{:else}
							<button
								type="button"
								disabled={feed.gap.loading}
								aria-busy={feed.gap.loading}
								onclick={fillGap}
							>
								{#if feed.gap.loading}<Spinner inline />{m.feedGapLoading()}{:else}<span
										aria-hidden="true">↑</span
									>{m.feedGapLoad()}{/if}
							</button>
						{/if}
					</div>
				{/if}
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
	.feed-continue-bar {
		justify-self: center;
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}
	.feed-continue-dismiss {
		display: inline-grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border: 0;
		border-radius: var(--r-full);
		background: transparent;
		color: var(--text-muted);
		cursor: pointer;
	}
	.feed-continue-dismiss:hover {
		background: var(--bg-hover);
		color: var(--text);
	}
	.feed-continue-dismiss:focus-visible,
	.feed-continue-actions button:focus-visible,
	.feed-gap button:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.feed-continue {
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
	.feed-continue-failed {
		display: grid;
		justify-items: center;
		gap: 8px;
		padding: 4px 8px;
		text-align: center;
	}
	.feed-continue-failed p,
	.feed-gap p {
		margin: 0;
		color: var(--danger);
		font-size: 13px;
		overflow-wrap: anywhere;
	}
	.feed-continue-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.feed-continue-actions button,
	.feed-gap button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: 0 14px;
		border: 1px solid var(--line);
		border-radius: var(--r-full);
		background: var(--bg-raised);
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}
	.feed-continue-actions button:hover,
	.feed-gap button:hover:not(:disabled) {
		background: var(--bg-hover);
	}
	.feed-gap {
		display: grid;
		justify-items: center;
		gap: 8px;
		padding: 6px 0;
		border-block: 1px dashed var(--line);
	}
	.feed-gap button {
		border-color: var(--accent-border);
		color: var(--accent-strong);
	}
	.feed-gap button:disabled {
		cursor: progress;
		opacity: 0.8;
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
	/* 右ペイン（shell.css の 1180px）が見える幅では、まとめは右ペイン側に出す。 */
	@media (min-width: 1180px) {
		.home-digest-narrow {
			display: none;
		}
	}
</style>
