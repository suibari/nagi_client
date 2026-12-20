<script lang="ts">
	import { goto } from '$app/navigation';
	import { getEmojiGuide } from '$lib/api/appview';
	import type { EmojiGuideItem, EmojiView } from '$lib/api/types';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { GUIDE_REQUEST, visibleGuideItems } from '$lib/emoji/emojiGuide';
	import { explanationText } from '$lib/emoji/explanations';
	import { addFavorite, isFavorite, loadFavorites, removeFavorite } from '$lib/emoji/favorites';
	import { hiddenReactionEmoji } from '$lib/emoji/hiddenEmoji';
	import { reactionChoiceKey, type ReactionChoice } from '$lib/emoji/reactionUsage';
	import { failureMessage } from '$lib/errors/failure-message';
	import { NAGI_SERVER } from '$lib/errors/failure-server';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import { preferences } from '$lib/preferences/preferences.svelte';
	import { untrack } from 'svelte';

	let { onfavoriteschange }: { onfavoriteschange?: () => void } = $props();

	let items = $state<EmojiGuideItem[]>([]);
	let loading = $state(true);
	let error = $state('');
	let message = $state('');
	let favorites = $state<ReactionChoice[]>([]);
	let draw = 0;
	let request = 0;

	// ミュートの一覧が後から届いても、その時点で除く。
	const visible = $derived(visibleGuideItems(items, hiddenReactionEmoji));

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
			const result = await getEmojiGuide(GUIDE_REQUEST, draw ? draw : undefined);
			if (current !== request) return;
			items = Array.isArray(result?.emojis) ? result.emojis : [];
		} catch (cause) {
			if (current !== request) return;
			error = failureMessage(cause, m.emojiGuideLoadLead(), { server: NAGI_SERVER });
		} finally {
			if (current === request) loading = false;
		}
	}

	untrack(() => void load());

	function more() {
		draw = Date.now();
		void load();
	}

	function toggleFavorite(emoji: EmojiView) {
		message = '';
		if (!$session) {
			// 未ログインのお気に入りは、リアクションと同じくログインへ進め、ずかんに戻す。
			setOAuthReturnTo('/emoji?tab=guide');
			void goto('/login');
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

<div class="emoji-guide">
	<p class="emoji-guide-intro">{m.emojiGuideNote()}</p>
	{#if message}<p class="emoji-guide-message" role="status">{message}</p>{/if}
	{#if loading && !visible.length}
		<Spinner />
	{:else if error}
		<div class="emoji-guide-error" role="alert">
			<p>{error}</p>
			<Button onclick={() => void load()}>{m.retry()}</Button>
		</div>
	{:else if !visible.length}
		<p class="emoji-guide-empty">{m.emojiGuideEmpty()}</p>
	{:else}
		<ul class="emoji-guide-list" aria-busy={loading}>
			{#each visible as item (item.emoji.uri)}
				{@const name = `:${displayEmojiName(item.emoji.name)}:`}
				{@const favorite = Boolean($session) && isFavorite(favorites, item.emoji)}
				<li class="emoji-guide-item">
					<BluemojiMedia emoji={item.emoji} nameTitle={false} />
					<div class="emoji-guide-meta">
						<strong>{name}</strong>
						{#if item.explanation}<p lang={i18n.locale}>
								{explanationText(item.explanation.long, i18n.locale)}
							</p>{/if}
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
			{/each}
		</ul>
		<div class="emoji-guide-more">
			<Button onclick={more} disabled={loading}>
				<Icon name="refresh" size={16} />
				<span>{m.emojiGuideMore()}</span>
			</Button>
		</div>
	{/if}
</div>
