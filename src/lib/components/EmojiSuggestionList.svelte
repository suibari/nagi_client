<script lang="ts">
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import type { EmojiSuggestion } from '$lib/emoji/emojiSearch';
	import {
		SuggestionMeaningTracker,
		suggestionMeaningText,
		type EmojiMeaningSource,
		type SuggestionMeaningState,
	} from '$lib/emoji/suggestionMeaning';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import SuggestionList from './SuggestionList.svelte';

	let {
		emojis,
		activeIndex,
		onchoose,
		onactivate,
		pending = false,
		meaningSource,
	}: {
		emojis: EmojiSuggestion[];
		activeIndex: number;
		onchoose: (emoji: EmojiSuggestion) => void;
		onactivate?: (index: number) => void;
		pending?: boolean;
		meaningSource?: EmojiMeaningSource;
	} = $props();

	let meaning = $state<SuggestionMeaningState>({ kind: 'none' });
	// svelte-ignore state_referenced_locally
	const tracker = new SuggestionMeaningTracker((next) => (meaning = next), meaningSource);
	const active = $derived(
		emojis.length ? emojis[Math.min(Math.max(activeIndex, 0), emojis.length - 1)] : undefined,
	);
	$effect(() => tracker.select(active));
	const meaningText = $derived(
		meaning.kind === 'custom' ? suggestionMeaningText(meaning.explanation, i18n.locale) : null,
	);
</script>

<div class="emoji-suggestion-panel">
	<SuggestionList
		items={emojis}
		{activeIndex}
		{onchoose}
		{onactivate}
		{pending}
		keyOf={(item) => (item.kind === 'custom' ? item.emoji.uri : item.emoji)}
		listClass="emoji-suggestions"
		ariaLabel={m.emojiSuggestions()}
	>
		{#snippet row(item)}
			{#if item.kind === 'custom'}
				<span class="emoji-suggestion-media"><BluemojiMedia emoji={item.emoji} /></span>
				<span class="emoji-suggestion-copy"
					><strong>:{displayEmojiName(item.emoji.name)}:</strong></span
				>
			{:else}
				<span class="emoji-suggestion-media emoji-suggestion-unicode">{item.emoji}</span>
				<span class="emoji-suggestion-copy">{item.label}</span>
			{/if}
		{/snippet}
	</SuggestionList>
	<!-- 読み上げの領域は出し入れせずに置いておく（出した瞬間の中身は読まれないため）。 -->
	<div
		class="emoji-suggestion-meaning"
		hidden={meaning.kind !== 'custom'}
		aria-live="polite"
		aria-atomic="true"
		aria-busy={meaning.kind === 'custom' && meaning.loading}
		data-testid="emoji-suggestion-meaning"
	>
		{#if meaning.kind === 'custom'}
			<p lang={meaningText ? i18n.locale : undefined}>
				<strong class="emoji-suggestion-meaning-name">:{displayEmojiName(meaning.name)}:</strong>
				{#if meaningText}<span class="emoji-suggestion-meaning-text">{meaningText}</span>{/if}
			</p>
		{/if}
	</div>
</div>
