<script lang="ts">
	import type { ActorView, OmikujiPaperView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { omikujiNumber, toKanjiNumber } from '$lib/seasonal/omikuji';
	import Avatar from '../Avatar.svelte';

	/**
	 * おみくじの紙（SEASON-10）。本物のおみくじのように、番号・題・項目ごとの欄・締めを書き、
	 * 朱印を押す。題と見出しは明朝体のサブセット、本文は端末の明朝体。
	 */
	let {
		paper,
		actor,
		unfold = false,
	}: { paper: OmikujiPaperView; actor?: ActorView; unfold?: boolean } = $props();
	const ja = $derived(i18n.locale === 'ja');
	const number = $derived(omikujiNumber(paper.title));
	const closing = $derived(ja ? paper.commentJa : (paper.commentEn ?? paper.commentJa));
	const writing = $derived(paper.commentStatus === 'writing');
	// 書き上がる解説のふつうの長さに合わせた行数（SEASON-10）。
	const itemLines = $derived(ja ? 2 : 3);
	const CLOSING_LINES = 5;
</script>

{#snippet placeholder(count: number)}
	<span class="placeholder" aria-hidden="true">
		{#each { length: count }, i (i)}<span class="line"></span>{/each}
	</span>
{/snippet}

<article class="paper" class:unfold aria-label={paper.title}>
	<div class="frame">
		<header class="head">
			<span class="number">{ja ? `第${toKanjiNumber(number)}番` : `No. ${number}`}</span>
			<span class="kind">{m.hatsunagiFortune()}</span>
		</header>
		<div class="body">
			<h3 class="title">{paper.title}</h3>
			<dl class="items" aria-busy={writing}>
				{#each paper.items as item (item.key)}
					{@const line = ja ? item.commentJa : (item.commentEn ?? item.commentJa)}
					<div class="item">
						<dt>{ja ? item.labelJa : item.labelEn}</dt>
						<dd>
							{#if line}{line}{:else if writing}{@render placeholder(itemLines)}{/if}
						</dd>
					</div>
				{/each}
			</dl>
		</div>
		<section class="closing">
			<h4>{m.hatsunagiClosingTitle()}</h4>
			{#if closing}
				<p>{closing}</p>
			{:else if writing}
				<p class="writing" role="status">{m.hatsunagiCommentWriting()}</p>
				{@render placeholder(CLOSING_LINES)}
			{/if}
			<span class="seal" aria-hidden="true">凪</span>
		</section>
	</div>
	{#if actor}
		<footer class="by">
			<Avatar {actor} size="small" />
			<span>{m.hatsunagiTiedBy({ name: actor.displayName || actor.handle })}</span>
		</footer>
	{/if}
</article>

<style>
	.paper {
		inline-size: min(100%, 400px);
		margin-inline: auto;
		padding: 12px;
		border-radius: 2px;
		background: var(--hatsunagi-paper);
		color: var(--hatsunagi-ink);
		text-align: start;
		box-shadow:
			0 1px 0 var(--hatsunagi-paper-edge),
			0 12px 28px rgba(60, 40, 20, 0.16);
		transform-origin: top center;
	}
	.paper.unfold {
		animation: unfold 520ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.frame {
		display: grid;
		gap: 16px;
		padding: 16px 16px 20px;
		border: 3px double var(--hatsunagi-red);
	}
	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--hatsunagi-red);
		font-family: var(--hatsunagi-mincho);
		font-weight: 600;
		color: var(--hatsunagi-red);
	}
	.number {
		font-size: 0.875rem;
	}
	.kind {
		font-size: 1.125rem;
		letter-spacing: 0.4em;
		margin-right: -0.4em;
	}
	.body {
		display: flex;
		gap: 16px;
		align-items: stretch;
	}
	.title {
		flex: none;
		margin: 0;
		padding: 4px 0;
		writing-mode: vertical-rl;
		font-family: var(--hatsunagi-mincho);
		font-size: 1.75rem;
		font-weight: 600;
		line-height: 1.25;
		letter-spacing: 0.08em;
		max-block-size: 13em;
		color: var(--hatsunagi-ink);
	}
	.items {
		flex: 1;
		display: grid;
		margin: 0;
		border: 1px solid var(--hatsunagi-red);
	}
	.item {
		display: grid;
		grid-template-columns: 40px 1fr;
	}
	.item + .item {
		border-top: 1px solid var(--hatsunagi-red);
	}
	dt {
		display: grid;
		place-items: center;
		padding: 8px 0;
		border-right: 1px solid var(--hatsunagi-red);
		writing-mode: vertical-rl;
		font-family: var(--hatsunagi-mincho);
		font-size: 1rem;
		font-weight: 600;
		letter-spacing: 0.2em;
		color: var(--hatsunagi-red);
	}
	dd {
		margin: 0;
		padding: 8px 12px;
		align-self: center;
		font-family: var(--hatsunagi-serif);
		font-size: 0.875rem;
		line-height: 1.7;
	}
	.closing {
		position: relative;
		padding-top: 12px;
		border-top: 1px solid var(--hatsunagi-paper-edge);
	}
	h4 {
		margin: 0 0 4px;
		font-family: var(--hatsunagi-mincho);
		font-size: 0.8125rem;
		font-weight: 600;
		color: var(--hatsunagi-ink-muted);
	}
	.closing p,
	.closing .placeholder {
		margin: 0;
		padding-right: 48px;
		font-family: var(--hatsunagi-serif);
		font-size: 0.875rem;
		line-height: 1.8;
	}
	.writing {
		color: var(--hatsunagi-ink-muted);
	}
	.placeholder,
	.line {
		display: block;
	}
	/* 1行ぶんの高さの中央に、文字の代わりの薄い墨の線を引く。 */
	.line {
		block-size: calc(1em * var(--line-height, 1.7));
		background: linear-gradient(var(--hatsunagi-ink), var(--hatsunagi-ink)) left center / 100% 0.6em
			no-repeat;
		opacity: 0.1;
		animation: writing-pulse 1.6s ease-in-out infinite;
	}
	.closing .line {
		--line-height: 1.8;
	}
	.line:last-child {
		background-size: 60% 0.6em;
	}
	.seal {
		position: absolute;
		right: 0;
		bottom: -4px;
		display: grid;
		place-items: center;
		inline-size: 40px;
		block-size: 40px;
		border: 2px solid var(--hatsunagi-red);
		border-radius: 4px;
		color: var(--hatsunagi-red);
		font-family: var(--hatsunagi-mincho);
		font-size: 1.375rem;
		font-weight: 600;
		opacity: 0.85;
		transform: rotate(-6deg);
	}
	.by {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 12px 4px 0;
		font-size: 0.8125rem;
		color: var(--hatsunagi-ink-muted);
	}
	@keyframes writing-pulse {
		50% {
			opacity: 0.05;
		}
	}
	@keyframes unfold {
		from {
			opacity: 0;
			transform: translateY(-12px) scaleY(0.4);
		}
		to {
			opacity: 1;
			transform: none;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.paper.unfold,
		.line {
			animation: none;
		}
	}
</style>
