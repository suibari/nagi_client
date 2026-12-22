<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { EmojiSelection, MentionSelection } from '$lib/atproto/facets';
	import { m } from '$lib/i18n/i18n.svelte';
	import MarkdownPalette, { type MarkdownFormat } from './MarkdownPalette.svelte';
	import ComposerInput from './ComposerInput.svelte';
	import type { ComposerEmbeds } from './composer-embeds';
	import Icon from './shell/Icon.svelte';
	import { parseContentWarning } from '$lib/atproto/contentWarning';
	import { isWideComposer, type ComposerMode } from '$lib/post/composer-mode';
	import type { EmojiView } from '$lib/api/types';
	import QuickEmojiPalette from './QuickEmojiPalette.svelte';
	import TagPalette from './TagPalette.svelte';
	import ContentWarningPicker from './ContentWarningPicker.svelte';

	let {
		value = $bindable(''),
		mentions = $bindable<MentionSelection[]>([]),
		emojis = $bindable<EmojiSelection[]>([]),
		mentionSuggestionsEnabled = true,
		emojiPickerEnabled = true,
		tagPaletteEnabled = true,
		unicodeEmojiOnly = false,
		id,
		placeholder,
		ariaLabel,
		disabled = false,
		contentWarningEnabled = true,
		contentWarningLabelsEnabled = false,
		selfLabels = $bindable<string[]>([]),
		mediaWarningEnabled = false,
		mediaWarning = $bindable(false),
		hasMedia = false,
		mode = 'rich',
		onsubmit,
		onpaste,
		ontextinput,
		oncompositionchange,
		tools,
		embeds,
	}: {
		value?: string;
		mentions?: MentionSelection[];
		emojis?: EmojiSelection[];
		mentionSuggestionsEnabled?: boolean;
		emojiPickerEnabled?: boolean;
		tagPaletteEnabled?: boolean;
		unicodeEmojiOnly?: boolean;
		id?: string;
		placeholder?: string;
		ariaLabel?: string;
		disabled?: boolean;
		contentWarningEnabled?: boolean;
		contentWarningLabelsEnabled?: boolean;
		selfLabels?: string[];
		/** CWメニューに「画像・動画をぼかす」を出すか。画像ごとのCWボタンは持たない。 */
		mediaWarningEnabled?: boolean;
		mediaWarning?: boolean;
		hasMedia?: boolean;
		/**
		 * 入力欄はどのモードでも記法をその場で装飾して見せる（プレビュー欄は持たない）。
		 * simple（あっさり）は文字装飾のボタンだけを畳み、本文・画像・CW に絞る。
		 * rich（しっかり）と blog（ブログ）は文字装飾のボタンも出す。
		 */
		mode?: ComposerMode;
		onsubmit?: () => void;
		onpaste?: (event: ClipboardEvent) => void;
		ontextinput?: (event: InputEvent) => void;
		oncompositionchange?: (composing: boolean) => void;
		tools?: Snippet;
		/** 記事本文で、URL 行・画像行の下に重ねて見せるリンクカードと画像。 */
		embeds?: ComposerEmbeds;
	} = $props();

	let editor = $state<{
		applyMarkdown: (format: MarkdownFormat) => void;
		applyContentWarning: () => void;
		insertAtCaret: (text: string) => void;
		insertBlock: (text: string) => void;
		insertEmoji: (emoji: string | EmojiView) => void;
		insertEmojiAfterSelection: (emoji: EmojiView) => void;
		insertTag: (tag: string) => void;
	}>();

	export function insertAtCaret(text: string) {
		editor?.insertAtCaret(text);
	}

	export function insertEmojiAfterSelection(emoji: EmojiView) {
		editor?.insertEmojiAfterSelection(emoji);
	}

	/** 記事本文の画像のように、独立した1行として差し込む。 */
	export function insertBlock(text: string) {
		editor?.insertBlock(text);
	}
	let emojiPickerOpen = $state(false);
	let tagPaletteOpen = $state(false);
	let tagButton = $state<HTMLButtonElement>();
	let emojiButton = $state<HTMLButtonElement>();
	let contentWarningPickerOpen = $state(false);
	let contentWarningButton = $state<HTMLButtonElement>();
	let hasSelection = $state(false);
	/** ラベルか画像のぼかしを選べるときはメニューを開く。本文だけなら選択範囲へ直接掛ける。 */
	const contentWarningMenu = $derived(contentWarningLabelsEnabled || mediaWarningEnabled);
	let contentWarning = $derived(parseContentWarning(value));
	let contentWarningError = $derived(
		contentWarning.status === 'invalid'
			? contentWarning.reason === 'multiple'
				? m.contentWarningMultiple()
				: contentWarning.reason === 'empty'
					? m.contentWarningEmpty()
					: m.contentWarningUnmatched()
			: '',
	);
</script>

<div class="composer-write" class:blog={mode === 'blog'}>
	<ComposerInput
		bind:this={editor}
		bind:value
		bind:mentions
		bind:emojis
		{mentionSuggestionsEnabled}
		{unicodeEmojiOnly}
		{id}
		{placeholder}
		{ariaLabel}
		{disabled}
		{onsubmit}
		{onpaste}
		{ontextinput}
		{oncompositionchange}
		{embeds}
		onselectionchange={(selected) => (hasSelection = selected)}
	/>
	<div class="composer-tools" class:with-leading={tools}>
		{#if tools}<div class="composer-tools-leading">{@render tools()}</div>{/if}
		<div class="composer-format-tools">
			{#if tagPaletteEnabled}<button
					bind:this={tagButton}
					class="icon-action"
					class:active={tagPaletteOpen}
					type="button"
					{disabled}
					aria-label={m.insertTag()}
					title={m.insertTag()}
					aria-haspopup="dialog"
					aria-expanded={tagPaletteOpen}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => (tagPaletteOpen = !tagPaletteOpen)}><Icon name="hash" size={17} /></button
				>{/if}
			{#if emojiPickerEnabled}<button
					bind:this={emojiButton}
					class="icon-action"
					class:active={emojiPickerOpen}
					type="button"
					{disabled}
					aria-label={m.insertEmoji()}
					title={m.insertEmoji()}
					aria-haspopup="dialog"
					aria-expanded={emojiPickerOpen}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => (emojiPickerOpen = !emojiPickerOpen)}
					><Icon name="emoji" size={17} /></button
				>{/if}
			{#if contentWarningEnabled}<button
					bind:this={contentWarningButton}
					class="icon-action content-warning-tool"
					class:active={contentWarning.status === 'valid' ||
						(contentWarningLabelsEnabled && selfLabels.length > 0) ||
						(mediaWarningEnabled && mediaWarning)}
					type="button"
					disabled={disabled ||
						(!contentWarningMenu && (!hasSelection || contentWarning.status === 'invalid'))}
					aria-label={contentWarningMenu ? m.contentWarningMenuTitle() : m.contentWarningSet()}
					title={contentWarningMenu ? m.contentWarningMenuTitle() : m.contentWarningSet()}
					aria-haspopup={contentWarningMenu ? 'menu' : undefined}
					aria-expanded={contentWarningMenu ? contentWarningPickerOpen : undefined}
					onmousedown={(event) => event.preventDefault()}
					onclick={() => {
						if (contentWarningMenu) contentWarningPickerOpen = !contentWarningPickerOpen;
						else editor?.applyContentWarning();
					}}><Icon name="warning" size={17} /></button
				>{/if}
			{#if isWideComposer(mode)}
				<MarkdownPalette {disabled} onformat={(format) => editor?.applyMarkdown(format)} />
			{/if}
		</div>
	</div>
</div>
{#if tagPaletteEnabled}<TagPalette
		bind:open={tagPaletteOpen}
		anchor={tagButton}
		select={(tag) => editor?.insertTag(tag)}
	/>{/if}
{#if emojiPickerEnabled}<QuickEmojiPalette
		bind:open={emojiPickerOpen}
		anchor={emojiButton}
		restoreFocusOnSelect={false}
		{unicodeEmojiOnly}
		select={(emoji) => editor?.insertEmoji(emoji)}
		ariaLabel={m.insertEmojiPickerAria()}
		choiceAriaLabel={(emoji) => m.insertEmojiChoiceAria({ emoji })}
	/>{/if}
{#if contentWarningEnabled && contentWarningMenu}<ContentWarningPicker
		bind:open={contentWarningPickerOpen}
		anchor={contentWarningButton}
		bind:selectedLabels={selfLabels}
		labelsEnabled={contentWarningLabelsEnabled}
		bind:mediaWarning
		{mediaWarningEnabled}
		{hasMedia}
		{hasSelection}
		textWarningDisabled={contentWarning.status === 'invalid'}
		{disabled}
		ontextwarning={() => editor?.applyContentWarning()}
	/>{/if}
{#if contentWarningError}<p class="error cw-error" role="alert">{contentWarningError}</p>{/if}

<style>
	.composer-tools {
		display: flex;
		align-items: flex-start;
		justify-content: flex-end;
		gap: 8px;
		min-width: 0;
	}

	.composer-tools.with-leading {
		justify-content: space-between;
	}

	.composer-tools-leading {
		flex: 1;
		min-width: 0;
	}

	.composer-format-tools {
		display: flex;
		align-items: center;
		gap: 4px;
	}

	.content-warning-tool.active {
		background: var(--accent-soft);
		color: var(--accent-strong);
	}

	.cw-error {
		margin: 4px 0 0;
		font-size: 0.78rem;
	}
</style>
