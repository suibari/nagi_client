<script lang="ts">
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { goto } from '$app/navigation';
	import type { EmojiGuideItem, EmojiGuideView, EmojiView } from '$lib/api/types';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import {
		guideSections,
		loadGuide,
		reshuffled,
		SECTION_SIZE,
		shuffled,
	} from '$lib/emoji/emojiGuide';
	import {
		SEARCH_DEBOUNCE_MS,
		SEARCH_QUERY_MAX,
		SEARCH_SIZE,
		searchGuideEmojis,
	} from '$lib/emoji/guideSearch';
	import EmojiCardDialog from '$lib/components/EmojiCardDialog.svelte';
	import EmojiComments from '$lib/components/EmojiComments.svelte';
	import EmojiExplanationReportDialog from '$lib/components/EmojiExplanationReportDialog.svelte';
	import { explanationText } from '$lib/emoji/explanations';
	import { addFavorite, isFavorite, loadFavorites, removeFavorite } from '$lib/emoji/favorites';
	import { hiddenReactionEmoji } from '$lib/emoji/hiddenEmoji';
	import { reactionChoiceKey, type ReactionChoice } from '$lib/emoji/reactionUsage';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { NAGI_SERVER } from '$lib/errors/failure-server';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import { withoutMutedEmojis } from '$lib/mute/mutes.svelte';
	import { preferences } from '$lib/preferences/preferences.svelte';
	import { untrack } from 'svelte';

	let { onfavoriteschange }: { onfavoriteschange?: () => void } = $props();

	let view = $state<Partial<EmojiGuideView>>();
	let reportTarget = $state<EmojiView>();
	/** 「くわしく」で開いている絵文字（EMOJI-16）。URLには残さない。 */
	let detailTarget = $state<EmojiGuideItem>();
	let loading = $state(true);
	let error = $state<ErrorText>('');
	let message = $state('');
	let favorites = $state<ReactionChoice[]>([]);
	let request = 0;
	/** よく使われている絵文字のうち、いま見せている数。 */
	let shown = $state(SECTION_SIZE);

	// ミュートの一覧が後から届いても、その時点で除く。混ぜた並びは変えない。
	const sections = $derived(guideSections(view, hiddenReactionEmoji));
	const popular = $derived(sections.popular.slice(0, shown));
	const empty = $derived(!sections.recent.length && !sections.popular.length);

	let query = $state('');
	let results = $state<EmojiGuideItem[]>([]);
	let searchLoading = $state(false);
	let searchError = $state<ErrorText>('');
	/** 「もう一度」で同じ語を探し直すための印。 */
	let searchAttempt = $state(0);
	const searchQuery = $derived(query.trim());
	const visibleResults = $derived.by(() => {
		const allowed = new Set(
			withoutMutedEmojis(results.map((item) => item.emoji)).map((emoji) => emoji.uri),
		);
		return results
			.filter((item) => allowed.has(item.emoji.uri) && !hiddenReactionEmoji(item.emoji))
			.slice(0, SEARCH_SIZE);
	});

	$effect(() => {
		const q = searchQuery;
		searchAttempt;
		searchError = '';
		if (!q) {
			results = [];
			searchLoading = false;
			return;
		}
		const controller = new AbortController();
		searchLoading = true;
		const timer = setTimeout(async () => {
			try {
				const found = await searchGuideEmojis(q, controller.signal);
				if (!controller.signal.aborted) results = found;
			} catch (cause) {
				if (controller.signal.aborted) return;
				searchError = describeFailure(cause, m.emojiGuideSearchLoadLead(), {
					server: NAGI_SERVER,
				});
			} finally {
				if (!controller.signal.aborted) searchLoading = false;
			}
		}, SEARCH_DEBOUNCE_MS);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	});

	$effect(() => {
		preferences.cacheVersion;
		$session?.did;
		favorites = loadFavorites();
	});

	async function load() {
		const current = ++request;
		loading = true;
		error = '';
		message = '';
		try {
			const result = await loadGuide();
			if (current !== request) return;
			view = { ...result, popular: shuffled(result.popular ?? []) };
			shown = SECTION_SIZE;
		} catch (cause) {
			if (current !== request) return;
			error = describeFailure(cause, m.emojiGuideLoadLead(), { server: NAGI_SERVER });
		} finally {
			if (current === request) loading = false;
		}
	}

	untrack(() => void load());

	function shuffle() {
		view = { ...view, popular: reshuffled(view?.popular ?? [], popular) };
		shown = SECTION_SIZE;
	}

	function goLogin() {
		// 未ログインのお気に入り・報告は、リアクションと同じくログインへ進め、ずかんに戻す。
		setOAuthReturnTo('/emoji?tab=guide');
		void goto('/login');
	}

	function report(emoji: EmojiView) {
		if (!$session) {
			goLogin();
			return;
		}
		reportTarget = emoji;
	}

	function toggleFavorite(emoji: EmojiView) {
		message = '';
		if (!$session) {
			goLogin();
			return;
		}
		const current = loadFavorites();
		if (isFavorite(current, emoji)) {
			favorites = removeFavorite(current, reactionChoiceKey({ kind: 'custom', emoji }));
		} else {
			const next = addFavorite(current, emoji);
			// 満杯なら元の配列が返る。既存のお気に入りは落とさない。
			if (next === current) {
				message = m.emojiFavoritesFull();
				return;
			}
			favorites = next;
		}
		onfavoriteschange?.();
	}
</script>

{#snippet card(item: EmojiGuideItem)}
	{@const name = `:${displayEmojiName(item.emoji.name)}:`}
	{@const favorite = Boolean($session) && isFavorite(favorites, item.emoji)}
	<li class="emoji-guide-item">
		<BluemojiMedia emoji={item.emoji} nameTitle={false} />
		<strong class="emoji-guide-name">{name}</strong>
		<button
			type="button"
			class="emoji-guide-details"
			aria-label={m.emojiGuideDetailsAria({ name })}
			onclick={() => {
				message = '';
				detailTarget = item;
			}}>{m.emojiGuideDetails()}</button
		>
		<button
			type="button"
			class="emoji-guide-favorite"
			class:active={favorite}
			aria-pressed={$session ? favorite : undefined}
			aria-label={`${favorite ? m.emojiMenuRemoveFavorite() : m.emojiMenuAddFavorite()} ${name}`}
			title={favorite ? m.emojiMenuRemoveFavorite() : m.emojiMenuAddFavorite()}
			onclick={() => toggleFavorite(item.emoji)}
		>
			<Icon name={favorite ? 'starFilled' : 'star'} size={18} />
		</button>
		{#if item.explanation}
			<p class="emoji-guide-explanation" lang={i18n.locale}>
				{explanationText(item.explanation.long, i18n.locale)}
			</p>
			<button
				type="button"
				class="emoji-guide-report"
				aria-label={`${m.emojiExplanationReport()} ${name}`}
				onclick={() => report(item.emoji)}>{m.emojiExplanationReport()}</button
			>
		{/if}
	</li>
{/snippet}

<div class="emoji-guide">
	<div class="emoji-guide-search" role="search">
		<Icon name="search" size={18} />
		<input
			type="search"
			bind:value={query}
			maxlength={SEARCH_QUERY_MAX}
			autocomplete="off"
			placeholder={m.emojiGuideSearchLabel()}
			aria-label={m.emojiGuideSearchLabel()}
		/>
	</div>
	{#if message}<p class="emoji-guide-message" role="status">{message}</p>{/if}
	{#if searchQuery}
		<section
			class="emoji-guide-section"
			aria-labelledby="emoji-guide-results"
			aria-busy={searchLoading}
		>
			<h2 id="emoji-guide-results" class="emoji-guide-heading">{m.emojiGuideSearchResults()}</h2>
			{#if searchError}
				<div class="emoji-guide-error">
					<p role="alert">{errorTextMessage(searchError)}</p>
					<ServiceStatusLink failure={searchError} />
					<Button onclick={() => searchAttempt++}>{m.retry()}</Button>
				</div>
			{:else if visibleResults.length}
				<ul class="emoji-guide-list" data-section="results">
					{#each visibleResults as item (item.emoji.uri)}{@render card(item)}{/each}
				</ul>
			{:else if searchLoading}
				<Spinner />
			{:else}
				<p class="emoji-guide-empty" role="status">{m.emojiGuideSearchEmpty()}</p>
			{/if}
		</section>
	{:else}
		<p class="emoji-guide-intro">{m.emojiGuideNote()}</p>
		{#if loading && empty}
			<Spinner />
		{:else if error}
			<div class="emoji-guide-error">
				<p role="alert">{errorTextMessage(error)}</p>
				<ServiceStatusLink failure={error} />
				<Button onclick={() => void load()}>{m.retry()}</Button>
			</div>
		{:else if empty}
			<p class="emoji-guide-empty">{m.emojiGuideEmpty()}</p>
		{:else}
			{#if sections.recent.length}
				<section class="emoji-guide-section" aria-labelledby="emoji-guide-recent">
					<h2 id="emoji-guide-recent" class="emoji-guide-heading">{m.emojiGuideRecentTitle()}</h2>
					<ul class="emoji-guide-list" data-section="recent">
						{#each sections.recent as item (item.emoji.uri)}{@render card(item)}{/each}
					</ul>
				</section>
			{/if}
			{#if popular.length}
				<section class="emoji-guide-section" aria-labelledby="emoji-guide-popular">
					<div class="emoji-guide-head">
						<h2 id="emoji-guide-popular" class="emoji-guide-heading">
							{m.emojiGuidePopularTitle()}
						</h2>
						{#if sections.popular.length > SECTION_SIZE}
							<Button size="sm" aria-label={m.emojiGuideShuffleAria()} onclick={shuffle}
								>{m.emojiGuideShuffle()}</Button
							>
						{/if}
					</div>
					<ul class="emoji-guide-list" data-section="popular">
						{#each popular as item (item.emoji.uri)}{@render card(item)}{/each}
					</ul>
					{#if sections.popular.length > shown}
						<div class="emoji-guide-more">
							<Button aria-label={m.emojiGuideMoreAria()} onclick={() => (shown += SECTION_SIZE)}
								>{m.emojiGuideMore()}</Button
							>
						</div>
					{/if}
				</section>
			{/if}
		{/if}
	{/if}
</div>
{#if detailTarget}
	<EmojiCardDialog
		item={detailTarget}
		{favorites}
		{message}
		ontogglefavorite={toggleFavorite}
		onlogin={goLogin}
		onclose={() => (detailTarget = undefined)}
	>
		{#snippet comments(current: EmojiGuideItem)}
			<EmojiComments
				emojiUri={current.emoji.uri}
				hasExplanation={Boolean(current.explanation)}
				loginReturnTo="/emoji?tab=guide"
			/>
		{/snippet}
	</EmojiCardDialog>
{/if}
{#if reportTarget}
	<EmojiExplanationReportDialog emoji={reportTarget} onclose={() => (reportTarget = undefined)} />
{/if}
