<script lang="ts">
	import { visibleNotifications } from '$lib/emoji/hiddenEmoji';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount, untrack } from 'svelte';
	import { getNotifications, getProfile, APPVIEW_URL } from '$lib/api/appview';
	import type { ActorView, NotificationView, ProfileDetail } from '$lib/api/types';
	import { adventDayFromReasonUri } from '$lib/advent/advent';
	import AvatarLink from '$lib/components/AvatarLink.svelte';
	import { stripMarkdown } from '$lib/atproto/markdown';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import { session, oauthReady } from '$lib/oauth/session.svelte';
	import { markAllSeen } from '$lib/notifications/unread.svelte';
	import { pageRefresh } from '$lib/components/shell/nav';
	import { startVisiblePolling } from '$lib/polling';
	import { notificationHref } from '$lib/notifications/href';
	import { m, dateLocale, i18n } from '$lib/i18n/i18n.svelte';
	import { languagePreferences } from '$lib/i18n/languagePreferences.svelte';
	import { isTranslationCandidate, postTranslations } from '$lib/i18n/postTranslations.svelte';
	import ContentWarningMask from '$lib/components/ContentWarningMask.svelte';
	import BusinessCard from '$lib/components/BusinessCard.svelte';
	import BusinessCardDialog from '$lib/components/BusinessCardDialog.svelte';
	import BusinessCardCandidate from '$lib/components/BusinessCardCandidate.svelte';
	import type { CandidateDecision } from '$lib/card/candidate';
	import { cardFromProfile, type BusinessCardData } from '$lib/card/data';
	import BskyNotificationList from '$lib/components/bsky/BskyNotificationList.svelte';
	import { getBskyNotifications, getModerationOpts } from '$lib/bsky/agent';
	import { isBskyNotificationVisible } from '$lib/bsky/notifications';
	import { ageAssurance } from '$lib/moderation/age.svelte';
	import { hasBlueskyViewScope } from '$lib/optin/scope-optin';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';

	/**
	 * Nagi と Bluesky の通知はタブで分ける（NOTIFY-07）。既読の正本が別々なので混ぜない。
	 * Bluesky のタブは Bluesky 連携をしている人にだけ出す。
	 */
	type NotificationTab = 'nagi' | 'bluesky';
	let blueskyLinked = $state(false);
	let blueskyUnread = $state(false);
	let blueskyUnreadRequest = 0;
	const tab = $derived<NotificationTab>(
		blueskyLinked && page.url.searchParams.get('tab') === 'bluesky' ? 'bluesky' : 'nagi',
	);
	function selectTab(next: NotificationTab) {
		const url = new URL(page.url);
		if (next === 'bluesky') url.searchParams.set('tab', 'bluesky');
		else url.searchParams.delete('tab');
		void goto(url, { replaceState: true, noScroll: true, keepFocus: true });
	}
	async function refreshBlueskyUnread() {
		const request = ++blueskyUnreadRequest;
		const current = $session;
		if (!current || !blueskyLinked || tab === 'bluesky') return;
		const viewer = { isAdult: ageAssurance.isAdult };
		try {
			const [{ items }, moderation] = await Promise.all([
				getBskyNotifications(undefined, { unreadOnly: true }),
				getModerationOpts(),
			]);
			if (request !== blueskyUnreadRequest || $session !== current) return;
			blueskyUnread = items.some((item) => isBskyNotificationVisible(item, moderation, viewer));
		} catch {
			// 次の再取得まで最後に確認できた状態を保つ。
		}
	}
	$effect(() => {
		const current = $session;
		blueskyLinked = false;
		blueskyUnread = false;
		if (!current) return;
		void hasBlueskyViewScope().then((linked) => {
			if ($session === current) blueskyLinked = linked;
		});
	});
	$effect(() => {
		void refreshBlueskyUnread();
		return () => {
			blueskyUnreadRequest++;
		};
	});
	// 表示した最新分までを一括既読にしてバッジを落とす。取得後に届いた通知はまだ見えていないので、
	// seenAt は表示済みの最新 createdAt に限る。Bluesky のタブを見ている間は Nagi の一覧が
	// 見えていないので既読にしない（NOTIFY-02）。一覧を取り直すたび、タブを戻したときにも走る。
	$effect(() => {
		if (tab === 'nagi' && items.length) untrack(() => void markAllSeen(items[0].createdAt));
	});
	let items = $state<NotificationView[]>([]);
	// 既読の境界は取得したままの items で決め、除いた通知も既読にする。
	const shownItems = $derived(visibleNotifications(items));
	let error = $state('');
	let loading = $state(true);
	let notificationCard = $state<BusinessCardData>();
	let cardComment = $state<string>();
	let cardBotActor = $state<ActorView>();
	let cardDialogOpen = $state(false);
	/** 名刺の候補（NOTIFY-18）に重ねる本人のプロフィール。候補の通知があるときだけ読む。 */
	let ownProfile = $state<ProfileDetail>();
	/** 候補を選んだ・非表示にした結果。通知からその行を外し、代わりに結果を1行出す。 */
	let candidateResult = $state<CandidateDecision>();
	const relativeTimeBase = Date.now();
	/** 通知カード全体がリンクなので、サムネはギャラリー無しの素の img で並べる。 */
	const MAX_THUMBS = 4;
	let loaded = $state(false);
	let reloading = false;

	/**
	 * 一覧を取り直して、表示した分までを既読にする。
	 * マウント時だけでなくタブ復帰・ナビ再タップでも走らせる。1回きりにしていた頃は、
	 * この画面を開いたまま戻ってきても一覧が伸びず、バッジの数字も消えなかった。
	 */
	async function reload() {
		if (reloading || !$session) return;
		reloading = true;
		try {
			items = (await getNotifications()).items;
			// 通知に引用は出さないので、prepare が引用まで展開しないよう必要な項目だけ渡す。
			// 既に翻訳済み/翻訳中の投稿は prepare が飛ばすので、ポーリングで重複リクエストにならない。
			void postTranslations.prepare(
				items.flatMap((item) =>
					item.post
						? [
								{
									uri: item.post.uri,
									cid: item.post.cid,
									text: item.post.text,
									langs: item.post.langs,
									contentWarning: item.post.contentWarning,
									deleted: item.post.deleted,
								},
							]
						: [],
				),
			);
			error = '';
			// 名刺更新があるときだけ本人の最新名刺を1回取得する。通知行には更新当時の
			// スナップショットが無いので、複数行があってもすべて現在の名刺を表示する。
			const needsProfile =
				(!notificationCard && items.some((item) => item.type === 'analysis')) ||
				(!ownProfile && items.some((item) => item.type === 'cardCandidate'));
			if (needsProfile) {
				try {
					const page = await getProfile($session.did, { limit: 1, lang: i18n.locale });
					notificationCard = cardFromProfile(page.profile, location.origin);
					cardComment = page.profile.comment;
					cardBotActor = page.feed.botActor;
					ownProfile = page.profile;
				} catch {
					// 通知一覧そのものは表示し、名刺だけ従来のプロフィールリンクへフォールバックする。
					notificationCard = undefined;
				}
			}
		} catch (e) {
			// 再取得の失敗で、すでに出ている一覧を消さない。
			if (!items.length) error = e instanceof Error ? e.message : m.notifFetchFailed();
		} finally {
			reloading = false;
			loading = false;
		}
	}

	// OAuth 復元は非同期なので oauthReady を待つ。待たずに required API を叩くと、リロード時に
	// session がまだ null で "Authentication required" になる。
	$effect(() => {
		if (!$oauthReady || loaded) return;
		if (!$session) {
			location.href = '/login';
			return;
		}
		loaded = true;
		void reload();
	});
	// タブ復帰（と保険の60秒ポーリング）で最新へ追従する。
	onMount(() =>
		startVisiblePolling(
			() => {
				void reload();
				void refreshBlueskyUnread();
			},
			60_000,
			{ onReturn: true },
		),
	);
	// ナビの通知アイコンをもう一度押したときも開き直す。reload() が読む状態を依存に
	// 取り込まないよう untrack する（取り込むと初回ロードと二重に走る）。
	let refreshHandled = 0;
	$effect(() => {
		const requested = $pageRefresh;
		if (requested === refreshHandled) return;
		refreshHandled = requested;
		untrack(() => {
			void reload();
			void refreshBlueskyUnread();
		});
	});
	function onCandidateDecided(decision: CandidateDecision) {
		candidateResult = decision;
		// 選んだ・非表示にした・置き換わっていた候補の通知は、AppView ももう返さない。
		items = items.filter((item) => item.type !== 'cardCandidate');
		// 選んだ名刺と、非表示にしたあとの名刺の有無を出し直す。
		notificationCard = undefined;
		ownProfile = undefined;
		void reload();
	}
	const candidateResultText = (decision: CandidateDecision) =>
		decision === 'accepted'
			? m.businessCardAcceptedStatus()
			: decision === 'stopped'
				? m.businessCardStoppedStatus()
				: m.businessCardReplacedStatus();
	/** ゼンカツはお題、ドローの控えは引いた札の名前を、投稿本文の代わりに出す。 */
	const cardSubjectText = (subject: NonNullable<NotificationView['cardSubject']>) =>
		subject.type === 'zenkatsu'
			? ((i18n.locale === 'ja' ? subject.themeJa : subject.themeEn) ?? subject.themeJa ?? '')
			: subject.cards.map((card) => (i18n.locale === 'ja' ? card.nameJa : card.nameEn)).join('、');
	const resolveImage = (url: string) => (url.startsWith('/') ? APPVIEW_URL + url : url);
	/**
	 * 通知は素のテキスト表示（カード全体がリンク）なので TranslateToggle は使わず、
	 * 共有ストアから訳文だけ受け取る。翻訳待ち／失敗のときは undefined を返して原文表示へ落とす。
	 * 流し見する画面なので「翻訳中…」や再試行リンクといった状態表示は出さない。
	 */
	function notificationTranslation(item: NotificationView) {
		const post = item.post;
		if (!post || !languagePreferences.autoTranslate) return undefined;
		const target = languagePreferences.translationLanguage;
		if (!isTranslationCandidate(post, target)) return undefined;
		const entry = postTranslations.entry(post.uri, post.cid, target);
		return entry?.status === 'translated' ? entry.text : undefined;
	}
	const relativeTime = (createdAt: string) => {
		const differenceSeconds = (new Date(createdAt).valueOf() - relativeTimeBase) / 1000;
		const absoluteSeconds = Math.abs(differenceSeconds);
		const formatter = new Intl.RelativeTimeFormat(dateLocale(), { numeric: 'auto' });
		if (absoluteSeconds < 60) return formatter.format(Math.round(differenceSeconds), 'second');
		if (absoluteSeconds < 3_600)
			return formatter.format(Math.round(differenceSeconds / 60), 'minute');
		if (absoluteSeconds < 86_400)
			return formatter.format(Math.round(differenceSeconds / 3_600), 'hour');
		return formatter.format(Math.round(differenceSeconds / 86_400), 'day');
	};
</script>

{#snippet reactionEmoji(reaction: NonNullable<NotificationView['reaction']>)}
	{#if reaction.bluemoji}<BluemojiMedia
			class="notification-emoji"
			emoji={reaction.bluemoji}
		/>{:else}{reaction.emoji}{/if}
{/snippet}

{#snippet notificationHead(item: NotificationView)}
	{@const cardKind = item.cardSubject?.type}
	<!--
		ゼンカツとドローの控えは本文を持たないので、「何に付いたのか」は文末で言い切る。
		ここを投稿と同じ文言にすると、英語で "to your post" と嘘をつくことになる。
	-->
	{@const reactedWithSuffix =
		cardKind === 'zenkatsu'
			? m.notifReactedWithZenkatsuSuffix()
			: cardKind === 'cardGet'
				? m.notifReactedWithCardSuffix()
				: m.notifReactedWithSuffix()}
	{@const reactedSuffix =
		cardKind === 'zenkatsu'
			? m.notifReactedZenkatsuSuffix()
			: cardKind === 'cardGet'
				? m.notifReactedCardSuffix()
				: m.notifReactedSuffix()}
	<div class="notification-head">
		<span class="what">
			<strong>{item.actor.displayName ?? item.actor.handle}</strong
			>{#if item.type === 'reaction' && item.reaction}{m.notifReactedWithPrefix()}{#each item.reactions?.length ? item.reactions : [item.reaction] as reaction}{@render reactionEmoji(
						reaction,
					)}{/each}{reactedWithSuffix}{:else if item.type === 'reply'}{m.notifRepliedSuffix()}{:else if item.type === 'reaction'}{reactedSuffix}{:else if item.type === 'diary'}{m.notifDiarySuffix()}{:else if item.type === 'analysis'}{m.notifAnalysisSuffix()}{:else if item.type === 'gift'}{m.notifGiftSuffix()}{:else if item.type === 'emoji'}{m.notifEmojiSuffix()}{:else if item.type === 'chronicle'}{m.notifChronicleSuffix()}{:else if item.type === 'mood'}{m.notifMoodSuffix()}{:else if item.type === 'advent'}{m.notifAdventSuffix()}{:else if item.type === 'cardCandidate'}{m.notifCardCandidateSuffix()}{:else}{m.notifMentionedSuffix()}{/if}
		</span>
		<time class="when" datetime={item.createdAt}>{relativeTime(item.createdAt)}</time>
	</div>
{/snippet}

{#snippet notificationContent(item: NotificationView)}
	{@const translated = notificationTranslation(item)}
	<!-- 返信/メンションは新しい投稿、リアクションは対象投稿を AppView が post に入れる。 -->
	{@const adventDay = item.type === 'advent' ? adventDayFromReasonUri(item.reasonUri) : undefined}
	{#if item.type === 'mood'}<p class="notification-subject">
			{m.notifMoodBody()}
		</p>{:else if adventDay}<p class="notification-subject">
			{m.notifAdventBody({ day: adventDay })}
		</p>{:else if item.type === 'diary' && item.diary}<p class="notification-subject">
			{stripMarkdown(item.diary.text)}
		</p>{:else if item.cardSubject}<p class="notification-subject">
			{cardSubjectText(item.cardSubject)}
		</p>{:else if item.post?.contentWarning}<p class="notification-subject">
			{m.contentWarningNotification()}
		</p>{:else if item.post?.text}{#if translated}<p class="notification-label">
				{m.translationLabel()}
			</p>{/if}
		<p class="notification-subject">
			{stripMarkdown(translated ?? item.post.text)}
		</p>{/if}
	{#if item.post?.images?.length}<div class="notification-thumbs">
			{#each item.post.images.slice(0, MAX_THUMBS) as image}
				{#if image.contentWarning}
					<ContentWarningMask kind="image" interactive={false}
						><img src={resolveImage(image.url)} alt="" loading="lazy" /></ContentWarningMask
					>
				{:else}
					<img src={resolveImage(image.url)} alt={image.alt} loading="lazy" />
				{/if}
			{/each}
		</div>{:else if item.post?.video}<div class="notification-thumbs">
			{#if item.post.video.contentWarning}
				<ContentWarningMask kind="image" interactive={false}
					><img src={item.post.video.thumbnail} alt="" loading="lazy" /></ContentWarningMask
				>
			{:else}
				<img src={item.post.video.thumbnail} alt={item.post.video.alt ?? ''} loading="lazy" />
			{/if}
		</div>{/if}
{/snippet}

<PageHeader title={m.navNotifications()} />
{#if blueskyLinked}
	<div class="notification-tabs" role="tablist" aria-label={m.notifTabsAria()}>
		<button
			type="button"
			role="tab"
			aria-selected={tab === 'nagi'}
			class:active={tab === 'nagi'}
			onclick={() => selectTab('nagi')}>{m.notifTabNagi()}</button
		>
		<button
			type="button"
			role="tab"
			aria-selected={tab === 'bluesky'}
			class:active={tab === 'bluesky'}
			onclick={() => selectTab('bluesky')}
			>{m.notifTabBluesky()}{#if blueskyUnread && tab !== 'bluesky'}<span
					class="notification-tab-dot"
					role="img"
					aria-label={m.notifTabBlueskyUnread()}
				></span>{/if}</button
		>
	</div>
{/if}
{#if blueskyLinked}
	<section class="timeline" hidden={tab !== 'bluesky'}>
		<BskyNotificationList
			active={tab === 'bluesky'}
			refreshToken={$pageRefresh}
			onseen={refreshBlueskyUnread}
		/>
	</section>
{/if}
<section class="timeline" hidden={tab !== 'nagi'}>
	{#if error}<div class="state error">{error}</div>
	{:else if loading}<Spinner />
	{:else}
		{#if candidateResult}
			<p class="state notification-result" role="status">
				{candidateResultText(candidateResult)}
				{#if candidateResult === 'stopped'}<a href="/settings/business-card"
						>{m.cardCandidateOpenSettings()}</a
					>{/if}
			</p>
		{/if}
		{#if !shownItems.length}<div class="state">{m.notifEmpty()}</div>{/if}
		{#each shownItems as item (item.id)}
			{#if item.type === 'cardCandidate'}
				{#if item.businessCardCandidate && ownProfile}
					<div class="notification card" class:unread={item.readAt == null}>
						<AvatarLink actor={item.actor} size="small" />
						<div class="notification-main">
							{@render notificationHead(item)}
							<div class="notification-name-card">
								<BusinessCardCandidate
									candidate={item.businessCardCandidate}
									profile={ownProfile}
									hasCurrentCard={!!notificationCard}
									ondecided={onCandidateDecided}
								/>
							</div>
						</div>
					</div>
				{:else}
					<!-- 候補かプロフィールを読めなかったときは、設定の名刺のページへ案内する。 -->
					<div class="notification card" class:unread={item.readAt == null}>
						<AvatarLink actor={item.actor} size="small" />
						<a class="notification-main" href="/settings/business-card">
							{@render notificationHead(item)}
						</a>
					</div>
				{/if}
			{:else if item.type === 'analysis' && notificationCard}
				<div class="notification card" class:unread={item.readAt == null}>
					<AvatarLink actor={item.actor} size="small" />
					<div class="notification-main">
						{@render notificationHead(item)}
						<div class="notification-name-card">
							<BusinessCard
								data={notificationCard}
								size="compact"
								onclick={() => (cardDialogOpen = true)}
							/>
						</div>
					</div>
				</div>
			{:else}
				<div class="notification card" class:unread={item.readAt == null}>
					<AvatarLink actor={item.actor} size="small" />
					<a class="notification-main" href={notificationHref(item, $session?.did)}>
						{@render notificationHead(item)}
						{@render notificationContent(item)}
					</a>
				</div>
			{/if}
		{/each}
	{/if}
</section>

{#if cardDialogOpen && notificationCard}
	<BusinessCardDialog
		data={notificationCard}
		comment={cardComment}
		botActor={cardBotActor}
		onclose={() => (cardDialogOpen = false)}
	/>
{/if}

<style>
	.notification-tabs {
		display: flex;
		gap: 4px;
		margin: 0 0 12px;
		padding: 3px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-2);
	}
	.notification-tabs button {
		position: relative;
		flex: 1;
		min-height: 34px;
		border: 0;
		border-radius: calc(var(--r-md) - 3px);
		background: none;
		color: var(--text-muted);
		font: inherit;
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}
	.notification-tabs button.active {
		background: var(--surface-1);
		color: var(--text-strong);
		box-shadow: var(--shadow-card);
	}
	.notification-tab-dot {
		display: inline-block;
		width: 7px;
		height: 7px;
		margin-left: 6px;
		border-radius: 50%;
		background: var(--accent);
		vertical-align: middle;
	}
	.timeline[hidden] {
		display: none;
	}
	.notification-result a {
		margin-inline-start: 8px;
	}
</style>
