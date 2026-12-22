<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { EmojiGuideItem, EmojiView } from '$lib/api/types';
	import EmojiCardDialog from '$lib/components/EmojiCardDialog.svelte';
	import EmojiComments from '$lib/components/EmojiComments.svelte';
	import { emojiCardHost } from '$lib/emoji/emojiCardHost.svelte';
	import { addFavorite, isFavorite, loadFavorites, removeFavorite } from '$lib/emoji/favorites';
	import { reactionChoiceKey, type ReactionChoice } from '$lib/emoji/reactionUsage';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo } from '$lib/oauth/session.svelte';
	import { preferences } from '$lib/preferences/preferences.svelte';

	/** 本文・リアクションの絵文字から開く詳細（EMOJI-09・EMOJI-16）。ルートのレイアウトに1つだけ置く。 */
	let favorites = $state<ReactionChoice[]>([]);
	let message = $state('');
	const current = $derived(emojiCardHost.current);
	const returnTo = $derived(`${page.url.pathname}${page.url.search}`);

	$effect(() => {
		preferences.cacheVersion;
		$session?.did;
		void current;
		favorites = loadFavorites();
	});

	// 作者のプロフィールなどへ移ったら閉じる。
	afterNavigate(() => {
		emojiCardHost.close();
		message = '';
	});

	function goLogin() {
		setOAuthReturnTo(returnTo);
		emojiCardHost.close();
		void goto('/login');
	}

	function toggleFavorite(emoji: EmojiView) {
		message = '';
		if (!$session) {
			goLogin();
			return;
		}
		const saved = loadFavorites();
		if (isFavorite(saved, emoji)) {
			favorites = removeFavorite(saved, reactionChoiceKey({ kind: 'custom', emoji }));
			return;
		}
		const next = addFavorite(saved, emoji);
		// 満杯なら元の配列が返る。既存のお気に入りは落とさない。
		if (next === saved) message = m.emojiFavoritesFull();
		else favorites = next;
	}
</script>

{#if current}
	{#key current}
		<EmojiCardDialog
			item={current.item}
			fromPost
			fallback={current.fallback}
			{favorites}
			{message}
			ontogglefavorite={toggleFavorite}
			onlogin={goLogin}
			onclose={() => {
				message = '';
				emojiCardHost.close();
			}}
		>
			{#snippet comments(item: EmojiGuideItem)}
				<EmojiComments
					emojiUri={item.emoji.uri}
					hasExplanation={Boolean(item.explanation)}
					loginReturnTo={returnTo}
				/>
			{/snippet}
		</EmojiCardDialog>
	{/key}
{/if}
