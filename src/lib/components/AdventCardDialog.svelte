<script lang="ts">
	import { onMount } from 'svelte';
	import type { AdventCardView } from '$lib/api/types';
	import {
		adventComment,
		adventPresentShareUrl,
		adventShareUrl,
		adventTitle,
		type AdventLocale,
	} from '$lib/advent/advent';
	import { postPageHref } from '$lib/feed/post-follow.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import AdventCard from './AdventCard.svelte';
	import ShareActions from './share/ShareActions.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * カードの拡大表示。本人だけがリンク（OGP はこのカードの画像）をシェアできる（SEASON-14）。
	 * present を渡すとプレゼントカード（SEASON-20・21）として、見出しとリンクだけを替える。
	 * 飾りから開いたプレゼントカード（公開URLの値を持たない）は gift を渡す（SEASON-27）。
	 */
	let {
		card,
		onclose,
		arrived = false,
		present,
		gift = false,
		viewerDid,
	}: {
		card: AdventCardView;
		onclose: () => void;
		/** 手紙の開封演出から来たとき。カードが下から浮かび上がる動きを省く。 */
		arrived?: boolean;
		/** プレゼントカードの公開URLの値。 */
		present?: string;
		/** 公開URLの値の無いプレゼントカード。シェアの操作を出さない。 */
		gift?: boolean;
		/** 閲覧者。渡さなければログイン中のアカウント。 */
		viewerDid?: string;
	} = $props();

	const locale = $derived<AdventLocale>(i18n.locale === 'ja' ? 'ja' : 'en');
	const mine = $derived(card.actor.did === (viewerDid ?? $session?.did));
	const origin = typeof location === 'undefined' ? '' : location.origin;
	const shareUrl = $derived(
		present
			? adventPresentShareUrl(origin, present, locale)
			: adventShareUrl(origin, card.day, locale),
	);
	const shareText = $derived(
		present
			? m.adventPresentShareText()
			: m.adventShareText({ day: card.day, title: adventTitle(card, locale) }),
	);
	const heading = $derived(
		present || gift
			? mine
				? m.adventPresentDialogTitleMine()
				: m.adventPresentDialogTitle({ name: card.actor.displayName || card.actor.handle })
			: mine
				? m.adventDialogTitleMine({ day: card.day })
				: m.adventDialogTitle({ day: card.day }),
	);
	let closeButton = $state<HTMLElement>();

	onMount(() => {
		closeButton?.focus();
	});

	function keydown(event: KeyboardEvent) {
		if (event.key === 'Escape') onclose();
	}
	function backdropClick(event: MouseEvent) {
		if (event.target === event.currentTarget) onclose();
	}
</script>

<svelte:window onkeydown={keydown} />
<div class="advent-backdrop" role="presentation" onclick={backdropClick}>
	<div
		class="advent-dialog"
		class:arrived
		role="dialog"
		aria-modal="true"
		aria-labelledby="advent-dialog-title"
	>
		<div class="dialog-head">
			<h2 id="advent-dialog-title">{heading}</h2>
			<button
				bind:this={closeButton}
				type="button"
				class="close"
				aria-label={m.close()}
				onclick={onclose}
			>
				<Icon name="close" size={20} />
			</button>
		</div>
		<AdventCard {card} {locale} />
		<!-- スマホ幅ではカードの文字が小さくなるので、読める大きさでも添える。 -->
		<div class="readable">
			<p class="readable-title">{adventTitle(card, locale)}</p>
			<p class="readable-comment">{adventComment(card, locale)}</p>
		</div>
		{#if mine}<p class="mine-note">
				{present || gift ? m.adventPresentMineNote() : m.adventMineNote()}
			</p>{/if}
		{#if mine && !gift}
			<div class="actions">
				<ShareActions url={shareUrl} text={shareText} kind="advent" onshared={onclose} />
			</div>
		{/if}
		{#if card.postUri}
			<a class="post-link" href={postPageHref({ uri: card.postUri })} onclick={onclose}
				>{m.adventViewPost()} →</a
			>
		{/if}
	</div>
</div>

<style>
	.advent-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: grid;
		place-items: center;
		padding: 16px;
		background: var(--advent-veil);
	}
	.advent-dialog {
		display: grid;
		gap: 14px;
		inline-size: min(100%, 720px);
		max-block-size: 92dvh;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 16px;
		border-radius: var(--radius-l);
		background: var(--advent-night);
		color: var(--advent-cream);
		box-shadow: var(--shadow-pop);
		animation: rise 320ms cubic-bezier(0.2, 0.8, 0.3, 1);
	}
	.advent-dialog.arrived {
		animation: none;
	}
	.dialog-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	h2 {
		margin: 0;
		font-size: 1.05rem;
		font-weight: 700;
		color: var(--advent-gold-soft);
	}
	.close {
		display: grid;
		place-items: center;
		inline-size: 40px;
		block-size: 40px;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--advent-cream);
		cursor: pointer;
	}
	.close:hover {
		background: var(--advent-pine-dark);
	}
	.readable {
		display: none;
	}
	@media (max-width: 600px) {
		.readable {
			display: grid;
			gap: 4px;
		}
	}
	.readable p {
		margin: 0;
	}
	.readable-title {
		font-weight: 700;
		color: var(--advent-cream);
	}
	.readable-comment {
		font-size: 0.92rem;
		line-height: 1.6;
		color: var(--advent-cream-muted);
	}
	.mine-note {
		margin: 0;
		font-size: 0.9rem;
		color: var(--advent-cream-muted);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.actions :global(.btn) {
		gap: 6px;
	}
	.actions :global(.btn-secondary),
	.actions :global(.btn-ghost) {
		color: var(--advent-cream);
		border-color: var(--advent-pine-light);
		background: transparent;
	}
	.actions :global(.btn-secondary:hover:not(:disabled)),
	.actions :global(.btn-ghost:hover:not(:disabled)) {
		background: var(--advent-pine-dark);
		color: var(--advent-cream);
	}
	.post-link {
		justify-self: start;
		font-size: 0.9rem;
		color: var(--advent-gold);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(16px) scale(0.98);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.advent-dialog {
			animation: none;
		}
	}
</style>
