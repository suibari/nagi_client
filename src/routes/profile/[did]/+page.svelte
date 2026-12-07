<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { getProfile } from '$lib/api/appview';
	import type { ProfileDetail, ProfileFeedFilter } from '$lib/api/types';
	import { Feed, feedKey } from '$lib/feed/feed.svelte';
	import {
		isKossoriReactionItem,
		isNewsReactionItem,
		ProfileReactionFeed,
		reactionItemUri,
	} from '$lib/profile/reaction-feed.svelte';
	import ThreadUnit from '$lib/components/ThreadUnit.svelte';
	import NewsCard from '$lib/news/NewsCard.svelte';
	import KossoriReactionBubble from '$lib/components/KossoriReactionBubble.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import BusinessCardDialog from '$lib/components/BusinessCardDialog.svelte';
	import { cardFromProfile } from '$lib/card/data';
	import { browser } from '$app/environment';
	import ActorBadges from '$lib/components/ActorBadges.svelte';
	import CardCollection from '$lib/components/CardCollection.svelte';
	import ProfileAppLinks from '$lib/components/ProfileAppLinks.svelte';
	import ProfileDescription from '$lib/components/ProfileDescription.svelte';
	import ProfileWebsiteCard from '$lib/components/ProfileWebsiteCard.svelte';
	import InfiniteScroll from '$lib/components/InfiniteScroll.svelte';
	import MediaGrid from '$lib/components/MediaGrid.svelte';
	import BookmarksPanel from '$lib/components/BookmarksPanel.svelte';
	import { actorBadges } from '$lib/badges/badges';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { m, dateLocale, i18n } from '$lib/i18n/i18n.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { optimisticPosts } from '$lib/feed/optimistic-posts.svelte';
	import { followPostedScroll } from '$lib/feed/post-follow.svelte';
	import { postedSignal } from '$lib/feed/posted-signal.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';
	import BirthdayBalloons from '$lib/components/BirthdayBalloons.svelte';
	import ProfileTagList from '$lib/components/ProfileTagList.svelte';
	import { selectProfileTags } from '$lib/profile/tags';

	// カードはポストではないので Feed には載らない。タブだけ同じ並びに足す。
	type ProfileTab = ProfileFeedFilter | 'cards' | 'bookmarks';
	const publicTabs: Array<{ id: ProfileTab; label: () => string }> = [
		{ id: 'posts', label: m.profileTabPosts },
		{ id: 'replies', label: m.profileTabReplies },
		{ id: 'media', label: m.profileTabMedia },
		{ id: 'cards', label: m.profileTabCards },
	];
	let did = $derived(page.params.did ?? '');
	let isSelf = $derived(Boolean($session?.did && $session.did === did));
	let tabs = $derived(
		isSelf
			? [
					...publicTabs.slice(0, 3),
					{ id: 'reactions' as const, label: m.profileTabReactions },
					{ id: 'bookmarks' as const, label: m.bookmarkTab },
					...publicTabs.slice(3),
				]
			: publicTabs,
	);
	let tabsNav = $state<HTMLElement>();
	let tab = $state<ProfileTab>('posts');
	let profile = $state<ProfileDetail>();
	let reactionActor = $derived(profile ?? { did, handle: did });
	let muteError = $state('');
	let homeListError = $state('');
	async function toggleMute() {
		if (!profile) return;
		muteError = '';
		try {
			await mutes.toggleActor({
				did,
				handle: profile.handle,
				...(profile.displayName ? { displayName: profile.displayName } : {}),
				...(profile.avatar ? { avatar: profile.avatar } : {}),
			});
		} catch {
			muteError = m.muteUpdateFailed();
		}
	}
	async function toggleHomeList() {
		if (!profile) return;
		homeListError = '';
		try {
			await privateList.toggle({
				did,
				handle: profile.handle,
				...(profile.displayName ? { displayName: profile.displayName } : {}),
				...(profile.avatar ? { avatar: profile.avatar } : {}),
			});
		} catch {
			homeListError = m.homeListUpdateFailed();
		}
	}
	// 閲覧者ごとにキャッシュする。匿名取得後のログイン復元では本人向けの情報を再取得する。
	const feeds = new Map<string, Feed>();
	const reactionFeeds = new Map<string, ProfileReactionFeed>();
	let feed = $state<Feed>();
	let reactionFeed = $state<ProfileReactionFeed>();
	$effect(() => {
		void did;
		profile = undefined;
		feed = undefined;
		reactionFeed = undefined;
		const requested = page.url.searchParams.get('tab');
		tab =
			requested === 'cards' ||
			requested === 'media' ||
			((requested === 'bookmarks' || requested === 'reactions') && isSelf)
				? requested
				: 'posts';
		void tick().then(() =>
			tabsNav
				?.querySelector<HTMLElement>('[aria-current="page"]')
				?.scrollIntoView({ inline: 'center', block: 'nearest' }),
		);
	});
	$effect(() => {
		const actor = did;
		const viewer = $session?.did ?? '';
		const locale = i18n.locale;
		// カードタブでもプロフィール欄は要るので、投稿フィードは読んでおく。
		const filter: ProfileFeedFilter = tab === 'cards' || tab === 'bookmarks' ? 'posts' : tab;
		if (!actor) return;
		if (filter === 'reactions') {
			const key = `${viewer}:${actor}:reactions:${locale}`;
			let f = reactionFeeds.get(key);
			if (!f) {
				f = new ProfileReactionFeed((cursor) =>
					getProfile(actor, { filter, cursor, lang: locale }).then((response) => {
						if (actor !== response.profile.did)
							void goto(`/profile/${encodeURIComponent(response.profile.did)}${page.url.search}`, {
								replaceState: true,
								noScroll: true,
								keepFocus: true,
							});
						profile = response.profile;
						optimisticPosts.rememberActor(response.profile);
						return response.feed;
					}),
				);
				reactionFeeds.set(key, f);
				void f.load();
			}
			reactionFeed = f;
			return;
		}
		const key = `${viewer}:${actor}:${filter}:${locale}`;
		let f = feeds.get(key);
		if (!f) {
			f = new Feed(
				(cursor) =>
					// メディアはグリッド（1画像1タイル）なので、会話グループ化せず投稿単位で受け取る。
					// 畳むと同じスレッドの2枚目以降の画像がグリッドから落ちてしまう。
					getProfile(actor, { filter, cursor, lang: locale, group: filter !== 'media' }).then(
						(r) => {
							if (actor !== r.profile.did)
								void goto(`/profile/${encodeURIComponent(r.profile.did)}${page.url.search}`, {
									replaceState: true,
									noScroll: true,
									keepFocus: true,
								});
							profile = r.profile;
							optimisticPosts.rememberActor(r.profile);
							return r.feed;
						},
					),
				(item) => {
					if (item.author.did !== actor) return false;
					if (filter === 'posts') return !item.reply;
					if (filter === 'replies') return Boolean(item.reply);
					if (filter === 'media') return Boolean(item.images?.length || item.video);
					return false;
				},
			);
			feeds.set(key, f);
			void f.load();
		}
		feed = f;
	});
	const badges = $derived(actorBadges(profile));
	const profileTags = $derived.by(() =>
		profile ? selectProfileTags(profile.tags, profile.interestKeywords) : [],
	);
	// 名刺はヘッダーに並べず、アバターを押して開くモーダルに入れる。
	// アバター・表示名・ハンドルはプロフィール上部と丸ごと重複するので、
	// 常時出すとヘッダーが同じ情報で縦に伸びるだけになる。
	const cardData = $derived(browser ? cardFromProfile(profile, location.origin) : undefined);
	let cardDialogOpen = $state(false);
	const joined = $derived(
		profile?.joinedAt
			? new Date(profile.joinedAt).toLocaleDateString(dateLocale(), {
					year: 'numeric',
					month: 'long',
					day: 'numeric',
				})
			: undefined,
	);
	// ポストモーダルからの投稿を拾う。自分のプロフィールを見ながら投稿したときに、
	// 確定データ（botたんの返信予定など）まで反映されるようにする。
	let seenPosted = untrack(() => postedSignal.count);
	$effect(() => {
		if (postedSignal.count === seenPosted) return;
		seenPosted = postedSignal.count;
		void feed?.refresh();
	});
	// 投稿直後の画面追従。楽観カード → 確定カードで DOM が入れ替わる。
	followPostedScroll(() => feed?.visibleItems);
	function postDeleted(uri: string) {
		for (const cachedFeed of feeds.values()) cachedFeed.removePost(uri);
		for (const cachedFeed of reactionFeeds.values()) cachedFeed.removePost(uri);
	}
	onMount(() => {
		const timer = setInterval(() => {
			if (document.visibilityState === 'visible' && feed?.hasOptimistic()) void feed.refresh();
		}, 3_000);
		return () => clearInterval(timer);
	});
</script>

{#key did}
	{#if profile?.isBirthday}<BirthdayBalloons />{/if}
{/key}

{#if (tab === 'reactions' ? reactionFeed?.error : feed?.error) && !profile}
	<div class="state error">{tab === 'reactions' ? reactionFeed?.error : feed?.error}</div>
{:else}
	<header class="profile-header card">
		<div class="top">
			{#if cardData}
				<!-- 名刺があることは、アバターの周りを回る光で示す。押すと名刺が開く。 -->
				<button
					type="button"
					class="avatar-card-button"
					aria-label={m.nameCardOpenAria()}
					onclick={() => (cardDialogOpen = true)}
				>
					<Avatar actor={profile} size="large" />
				</button>
			{:else}
				<Avatar actor={profile} size="large" />
			{/if}
			<div class="profile-content">
				<div class="profile-heading">
					<div class="names">
						<h1>{profile?.displayName ?? profile?.handle ?? did}</h1>
						<span class="handle">@{profile?.handle ?? did}</span>
					</div>
					{#if $session?.did === did}
						<Button variant="secondary" size="sm" class="edit" href="/settings/profile"
							>{m.profileEdit()}</Button
						>
					{:else if $session && profile}
						<div class="profile-actions">
							{#if privateList.loaded && !profile.isBot}
								<Button
									variant="secondary"
									size="sm"
									type="button"
									class="edit"
									disabled={privateList.isPending(did) ||
										(!privateList.has(did) && privateList.members.length >= privateList.limit)}
									onclick={() => void toggleHomeList()}
								>
									{privateList.has(did) ? m.homeListRemove() : m.homeListAdd()}
								</Button>
							{/if}
							<!-- ミュートしても、このプロフィールの投稿は今までどおり見える（自分で開いたので）。
							     効くのはTL・検索・通知のほう。 -->
							<Button
								variant="secondary"
								size="sm"
								type="button"
								class="edit"
								disabled={mutes.isPending(did)}
								onclick={() => void toggleMute()}
							>
								{mutes.hasActor(did) ? m.unmuteUser() : m.muteUser()}
							</Button>
						</div>
					{/if}
				</div>
				{#if badges.length || profileTags.length}
					<div class="profile-meta">
						{#if badges.length}
							<div class="profile-badges"><ActorBadges actor={profile} /></div>
						{/if}
						{#if profileTags.length}
							<ProfileTagList tags={profileTags} className="profile-tags" />
						{/if}
					</div>
				{/if}
			</div>
		</div>
		{#if muteError}<p class="mute-error" role="alert">{muteError}</p>{/if}
		{#if homeListError}<p class="mute-error" role="alert">{homeListError}</p>{/if}
		{#if privateList.has(did) && mutes.hasActor(did)}
			<p class="muted home-list-note">{m.homeListMutedNote()}</p>
		{/if}
		{#if privateList.loaded && !privateList.has(did) && privateList.members.length >= privateList.limit}
			<p class="muted home-list-note">{m.homeListLimitReached()}</p>
		{/if}
		{#if profile?.description}<ProfileDescription text={profile.description} />{/if}
		<ProfileWebsiteCard did={profile?.did} />
		<ProfileAppLinks did={profile?.did} />
		<!-- SEASON-07: 本人がシェアしているふりかえり。閲覧者がミュートした相手には出さない。 -->
		{#if profile?.sharedWrappedYear && !mutes.hasActor(did)}
			<Button
				variant="secondary"
				size="sm"
				class="wrapped-link"
				href="/wrapped/{encodeURIComponent(did)}/{profile.sharedWrappedYear}"
				>{m.wrappedProfileButton({ year: profile.sharedWrappedYear })}</Button
			>
		{/if}
		<div class="profile-stats">
			<span
				><strong>{profile?.postCount ?? 0}</strong>
				{m.profilePostsUnit({ count: profile?.postCount ?? 0 })}</span
			>
			{#if joined}<span>{m.profileJoinedSince({ date: joined })}</span>{/if}
		</div>
	</header>
	<nav bind:this={tabsNav} class="profile-tabs" aria-label={m.profileTabsAria()}>
		{#each tabs as t (t.id)}
			<button
				class:active={tab === t.id}
				aria-current={tab === t.id ? 'page' : undefined}
				onclick={(event) => {
					tab = t.id;
					(event.currentTarget as HTMLElement).scrollIntoView({
						inline: 'center',
						block: 'nearest',
					});
				}}>{t.label()}</button
			>
		{/each}
	</nav>
	{#if tab === 'bookmarks' && isSelf}
		<section class="timeline">
			<BookmarksPanel />
		</section>
	{:else if tab === 'cards'}
		<section class="timeline">
			<CardCollection {did} isSelf={$session?.did === did} />
		</section>
	{:else if tab === 'reactions'}
		<section class="timeline" aria-busy={reactionFeed?.loading}>
			{#if !reactionFeed || (reactionFeed.loading && !reactionFeed.items.length)}
				<Spinner />
			{:else if reactionFeed.error && !reactionFeed.items.length}
				<div class="state error">
					{reactionFeed.error}<button
						class="icon-action"
						type="button"
						aria-label={m.retry()}
						title={m.retry()}
						onclick={() => reactionFeed?.load()}><Icon name="refresh" size={18} /></button
					>
				</div>
			{:else if !reactionFeed.items.length}
				<div class="state">{m.profileEmptyReactions()}</div>
			{:else}
				{#each reactionFeed.items as item (reactionItemUri(item))}
					{#if isNewsReactionItem(item)}
						<NewsCard news={item.news} botActor={reactionFeed.botActor} />
					{:else if isKossoriReactionItem(item)}
						<KossoriReactionBubble
							{item}
							actor={reactionActor}
							removable={isSelf}
							onremoved={() => reactionFeed?.removeReaction(item.reactionUri)}
						/>
					{:else}
						<ThreadUnit {item} botActor={reactionFeed.botActor} ondeleted={postDeleted} />
					{/if}
				{/each}
				<InfiniteScroll
					hasMore={reactionFeed.hasMore}
					loading={reactionFeed.loading}
					error={reactionFeed.error}
					onload={() => reactionFeed?.loadMore()}
				/>
			{/if}
		</section>
	{:else if tab === 'media'}
		<section class="timeline" aria-busy={feed?.loading}>
			<MediaGrid {feed} emptyLabel={m.profileEmptyMedia()} />
		</section>
	{:else}
		<section class="timeline" aria-busy={feed?.loading}>
			{#if !feed || (feed.loading && !feed.visibleItems.length)}<Spinner />
			{:else if feed.error && !feed.visibleItems.length}<div class="state error">
					{feed.error}<button
						class="icon-action"
						type="button"
						aria-label={m.retry()}
						title={m.retry()}
						onclick={() => feed?.load()}><Icon name="refresh" size={18} /></button
					>
				</div>
			{:else if !feed.visibleItems.length}<div class="state">{m.profileEmptyPosts()}</div>
			{:else}{#each feed.visibleItems as item (feedKey(item))}<ThreadUnit
						{item}
						botActor={feed.botActor}
						collapseBotReplies={!(tab === 'replies' && profile?.isBot)}
						ondeleted={postDeleted}
						onposted={() => void feed?.refresh()}
					/>{/each}<InfiniteScroll
					hasMore={feed.hasMore}
					loading={feed.loading}
					error={feed.error}
					onload={() => feed?.loadMore()}
				/>{/if}
		</section>
	{/if}
{/if}

{#if cardDialogOpen && cardData}
	<BusinessCardDialog
		data={cardData}
		comment={profile?.comment}
		botActor={feed?.botActor ?? reactionFeed?.botActor}
		onclose={() => (cardDialogOpen = false)}
	/>
{/if}
