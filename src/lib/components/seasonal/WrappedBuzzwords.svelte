<script lang="ts">
	import type { ActorView, WrappedBuzzwordView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { buzzwordPostHref, quoteBuzzword } from '$lib/seasonal/buzzwords';
	import Avatar from '../Avatar.svelte';

	/** 全肯定流行語大賞（SEASON-25）。先頭が大賞。回数・順位の数字は出さない。 */
	let { buzzwords, botActor }: { buzzwords: WrappedBuzzwordView[]; botActor?: ActorView } =
		$props();

	const grand = $derived(buzzwords[0]);
	const nominees = $derived(buzzwords.slice(1));
</script>

{#snippet term(item: WrappedBuzzwordView)}
	{@const href = buzzwordPostHref(item.postUri)}
	{@const text = quoteBuzzword(item.term)}
	{#if href}<a {href} aria-label={m.wrappedBuzzwordPostAria({ term: text })}>{text}</a
		>{:else}{text}{/if}
{/snippet}

<section class="block">
	<header class="block-head"><h3>{m.wrappedBuzzwordsTitle()}</h3></header>
	<div class="grand">
		<span class="label">{m.wrappedBuzzwordGrand()}</span>
		<p class="term">{@render term(grand)}</p>
		<div class="say">
			<!-- 話し手は botたんのアバター画像で示す。取れなかったときは汎用アイコンで代えず、出さない。 -->
			{#if botActor?.avatar}<span class="bot" aria-hidden="true"><Avatar actor={botActor} /></span
				>{/if}
			<p>{grand.comment}</p>
		</div>
	</div>
	{#if nominees.length}
		<ul class="nominees">
			{#each nominees as item (item.term)}
				<li>
					<span class="label small">{m.wrappedBuzzwordNominee()}</span>
					<p class="term small">{@render term(item)}</p>
					<p class="comment">{item.comment}</p>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="note">{m.wrappedBuzzwordsNote()}</p>
</section>

<style>
	.block {
		padding: 20px 24px 24px;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--surface-1);
	}
	.block-head {
		margin-bottom: 16px;
	}
	h3 {
		margin: 0;
		font-size: 1rem;
		font-weight: 600;
		color: var(--text-strong);
	}
	.grand {
		display: grid;
		justify-items: center;
		gap: 12px;
		padding: 24px 20px 20px;
		border-radius: 14px;
		background: var(--accent-softer);
		text-align: center;
	}
	.label {
		padding: 2px 12px;
		border-radius: 999px;
		background: var(--accent-strong);
		color: var(--text-on-accent);
		font-size: 0.8125rem;
		font-weight: 600;
		letter-spacing: 0.08em;
	}
	.label.small {
		padding: 1px 10px;
		background: var(--surface-3);
		color: var(--text-muted);
		font-size: 0.75rem;
		letter-spacing: 0.04em;
	}
	.term {
		margin: 0;
		font-size: clamp(2rem, 7vw, 2.75rem);
		font-weight: 700;
		line-height: 1.2;
		color: var(--accent-strong);
		overflow-wrap: anywhere;
	}
	.term.small {
		font-size: 1.375rem;
		color: var(--text-strong);
	}
	/* 文字の大きさと色は言葉の階層のまま、下線でリンクと分かるようにする。 */
	.term a {
		text-decoration: underline;
		text-decoration-thickness: 0.06em;
		text-underline-offset: 0.18em;
		border-radius: 4px;
	}
	.term a:hover {
		text-decoration-thickness: 0.12em;
	}
	.say {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		max-width: 34em;
		text-align: left;
	}
	.bot {
		flex-shrink: 0;
		display: flex;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--surface-1);
	}
	.say p {
		position: relative;
		margin: 0;
		padding: 10px 14px;
		border-radius: 4px 14px 14px 14px;
		background: var(--surface-1);
		color: var(--text);
		line-height: 1.7;
	}
	.nominees {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
		gap: 12px;
		margin: 12px 0 0;
		padding: 0;
		list-style: none;
	}
	.nominees li {
		display: grid;
		align-content: start;
		justify-items: start;
		gap: 6px;
		padding: 14px 16px;
		border: 1px solid var(--line);
		border-radius: 12px;
	}
	.comment {
		margin: 0;
		font-size: 0.875rem;
		line-height: 1.7;
		color: var(--text-muted);
	}
	.note {
		margin: 12px 0 0;
		font-size: 0.8125rem;
		color: var(--text-faint);
	}
	@media (max-width: 520px) {
		.block {
			padding: 16px 16px 20px;
		}
		.grand {
			padding: 20px 14px 16px;
		}
	}
</style>
