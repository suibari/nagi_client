<script lang="ts">
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { goto } from '$app/navigation';
	import { getEmojiGuide } from '$lib/api/appview';
	import type { EmojiGuideItem, EmojiGuideView, EmojiView } from '$lib/api/types';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import {
		guideSections,
		POPULAR_REQUEST,
		RECENT_REQUEST,
		type GuideSections,
	} from '$lib/emoji/emojiGuide';
	import EmojiExplanationReportDialog from '$lib/components/EmojiExplanationReportDialog.svelte';
	import { explanationText } from '$lib/emoji/explanations';
	import { addFavorite, isFavorite, loadFavorites, removeFavorite } from '$lib/emoji/favorites';
	import { hiddenReactionEmoji } from '$lib/emoji/hiddenEmoji';
	import { reactionChoiceKey, type ReactionChoice } from '$lib/emoji/reactionUsage';
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import { NAGI_SERVER } from '$lib/errors/failure-server';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import { preferences } from '$lib/preferences/preferences.svelte';
	import { untrack } from 'svelte';

	let { onfavoriteschange }: { onfavoriteschange?: () => void } = $props();

	let view = $state<Partial<EmojiGuideView>>();
	let reportTarget = $state<EmojiView>();
	let loading = $state(true);
	let error = $state<ErrorText>('');
	let message = $state('');
	let favorites = $state<ReactionChoice[]>([]);
	let request = 0;
	/** 読み込むたびに変える。よく使われている絵文字の並びを、開くたびに混ぜ直す。 */
	let seed = $state(Math.random());

	// ミュートの一覧が後から届いても、その時点で除く。並びは同じ読み込みの間は変えない。
	const sections = $derived.by((): GuideSections => {
		let state = Math.floor(seed * 2 ** 31) || 1;
		const random = () => {
			state = (state * 48271) % 2147483647;
			return state / 2147483647;
		};
		return guideSections(view, hiddenReactionEmoji, random);
	});
	const empty = $derived(!sections.recent.length && !sections.popular.length);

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
			const result = await getEmojiGuide(RECENT_REQUEST, POPULAR_REQUEST);
			if (current !== request) return;
			view = result ?? {};
			seed = Math.random();
		} catch (cause) {
			if (current !== request) return;
			error = describeFailure(cause, m.emojiGuideLoadLead(), { server: NAGI_SERVER });
		} finally {
			if (current === request) loading = false;
		}
	}

	untrack(() => void load());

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
		<div class="emoji-guide-meta">
			<strong>{name}</strong>
			{#if item.explanation}<p lang={i18n.locale}>
					{explanationText(item.explanation.long, i18n.locale)}
				</p>
				<button
					type="button"
					class="emoji-guide-report"
					aria-label={`${m.emojiExplanationReport()} ${name}`}
					onclick={() => report(item.emoji)}>{m.emojiExplanationReport()}</button
				>{/if}
		</div>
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
	</li>
{/snippet}

<div class="emoji-guide">
	<p class="emoji-guide-intro">{m.emojiGuideNote()}</p>
	{#if message}<p class="emoji-guide-message" role="status">{message}</p>{/if}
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
		{#if sections.popular.length}
			<section class="emoji-guide-section" aria-labelledby="emoji-guide-popular">
				<h2 id="emoji-guide-popular" class="emoji-guide-heading">{m.emojiGuidePopularTitle()}</h2>
				<ul class="emoji-guide-list" data-section="popular">
					{#each sections.popular as item (item.emoji.uri)}{@render card(item)}{/each}
				</ul>
			</section>
		{/if}
	{/if}
</div>
{#if reportTarget}
	<EmojiExplanationReportDialog emoji={reportTarget} onclose={() => (reportTarget = undefined)} />
{/if}
