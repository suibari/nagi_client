<script lang="ts">
	import type { InlineRun } from '$lib/atproto/markdown';
	import ContentWarningMask from './ContentWarningMask.svelte';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import { tagMenuTrigger } from '$lib/tag-favorites/tag-menu.svelte';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import { mutedEmoji } from '$lib/emoji/hiddenEmoji';
	import { emojiExplanationTrigger } from '$lib/emoji/explanationPopover.svelte';
	let { runs, warningState }: { runs: InlineRun[]; warningState: { revealed: boolean } } = $props();
	let unavailable = $state<string[]>([]);
</script>

{#each runs as run}{#snippet body()}{#if run.bluemoji && mutedEmoji(run.bluemoji)}:{displayEmojiName(
				run.bluemoji.name,
			)}:{:else if run.bluemoji && !unavailable.includes(run.bluemoji.uri)}<!-- キーボードでも解説（EMOJI-09）に届くようにフォーカスを受ける。 --><!-- svelte-ignore a11y_no_noninteractive_tabindex --><span
				class="inline-bluemoji-trigger"
				tabindex="0"
				use:emojiExplanationTrigger={{ emoji: run.bluemoji, longPress: true }}
				><BluemojiMedia
					class="inline-bluemoji"
					emoji={run.bluemoji}
					nameTitle={false}
					onunavailable={() => (unavailable = [...unavailable, run.bluemoji!.uri])}
				/></span
			>{:else if run.href}<a
				class="rich-link"
				class:rich-tag={Boolean(run.tag)}
				href={run.href}
				use:tagMenuTrigger={run.tag}
				target={run.external ? '_blank' : undefined}
				rel={run.external ? 'noopener noreferrer' : undefined}>{run.text}</a
			>{:else}{run.text}{/if}{/snippet}{#snippet coded()}{#if run.marks.includes('code')}<code
				>{@render body()}</code
			>{:else}{@render body()}{/if}{/snippet}{#snippet struck()}{#if run.marks.includes('strike')}<s
				>{@render coded()}</s
			>{:else}{@render coded()}{/if}{/snippet}{#snippet emphasized()}{#if run.marks.includes('italic')}<em
				>{@render struck()}</em
			>{:else}{@render struck()}{/if}{/snippet}{#snippet formatted()}{#if run.marks.includes('bold')}<strong
				>{@render emphasized()}</strong
			>{:else}{@render emphasized()}{/if}{/snippet}{#if run.contentWarning}<ContentWarningMask
			bind:revealed={warningState.revealed}
			showIcon={Boolean(run.contentWarningStart)}>{@render formatted()}</ContentWarningMask
		>{:else}{@render formatted()}{/if}{/each}

<style>
	/* 本文の絵文字は文字サイズの2倍に揃え、横長画像の比率も保つ。 */
	/* 長押しでタグのメニューを開くので、iOS のリンクプレビューと文字選択を出さない。 */
	:global(.rich-tag) {
		-webkit-touch-callout: none;
		-webkit-user-select: none;
		user-select: none;
	}

	/* 解説（EMOJI-09）を長押しで出すので、iOS の画像のメニューと文字選択を出さない。 */
	:global(.inline-bluemoji-trigger) {
		border-radius: 4px;
		-webkit-touch-callout: none;
		-webkit-user-select: none;
		user-select: none;
	}

	:global(.inline-bluemoji-trigger:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	:global(.inline-bluemoji) {
		display: inline-flex;
		min-width: 2em;
		height: 2em;
		vertical-align: -0.5em;
	}

	:global(.inline-bluemoji img) {
		width: auto;
		height: 100%;
		object-fit: contain;
	}

	:global(.inline-bluemoji canvas) {
		width: 2em;
		height: 100%;
	}
</style>
