<script lang="ts">
	import type { AutoDonatedCard } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';

	/**
	 * 引いた1枚がおすそわけボードに並んだときの案内（CARD-14）。
	 * 引いた画面の下に置き、受け取った Ƶ とボードへの入口を示す。
	 */
	let {
		donated,
		onnavigate,
	}: {
		donated: AutoDonatedCard;
		/** ボードへ移る前にダイアログを閉じるため。 */
		onnavigate: () => void;
	} = $props();
</script>

<section class="auto-donated" aria-live="polite">
	<img
		class="auto-bot"
		src="/bot_assist_petted.png"
		alt=""
		width="264"
		height="350"
		aria-hidden="true"
	/>
	<div class="auto-text">
		<p class="auto-title">
			{m.cardAutoDonatedTitle()}
			<strong class="auto-zenny">+{donated.zenny}<small>{m.boardUnit()}</small></strong>
		</p>
		<p class="auto-body">{m.cardAutoDonatedBody({ zenny: donated.zenny })}</p>
		<p class="auto-balance">{m.cardAutoDonatedBalance({ balance: donated.balance })}</p>
		<a class="auto-link" href="/cards?tab=board" onclick={onnavigate}>{m.cardAutoDonatedLink()} →</a
		>
	</div>
</section>

<style>
	.auto-donated {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0.6rem;
		inline-size: 100%;
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--accent-border);
		border-radius: var(--radius-m);
		background: var(--accent-softer);
		animation: auto-in 420ms ease-out both;
	}
	.auto-bot {
		inline-size: 52px;
		block-size: auto;
		image-rendering: pixelated;
	}
	.auto-text {
		display: grid;
		gap: 0.2rem;
	}
	.auto-text p {
		margin: 0;
	}
	.auto-title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 0.5rem;
		color: var(--text-strong);
		font-weight: 800;
		font-size: 0.92rem;
	}
	.auto-zenny {
		color: var(--accent-strong);
		font-size: 1.15rem;
		font-variant-numeric: tabular-nums;
		animation: auto-pop 700ms 240ms ease-out both;
	}
	.auto-zenny small {
		margin-inline-start: 0.15em;
		font-size: 0.75em;
	}
	.auto-body,
	.auto-balance {
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.auto-link {
		justify-self: start;
		color: var(--accent-strong);
		font-weight: 700;
		font-size: 0.85rem;
	}
	@keyframes auto-in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	@keyframes auto-pop {
		0% {
			opacity: 0;
			transform: scale(0.5);
		}
		60% {
			opacity: 1;
			transform: scale(1.25);
		}
		100% {
			transform: scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.auto-donated,
		.auto-zenny {
			animation: none;
		}
	}
</style>
