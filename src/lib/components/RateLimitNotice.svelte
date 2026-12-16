<script lang="ts">
	import { rateLimitNotice } from '$lib/api/rate-limit-notice.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
</script>

<!-- 読み上げに変化が伝わるよう、枠は常に置く。 -->
<div class="rate-limit-region" aria-live="polite">
	{#if rateLimitNotice.visible}
		<div class="rate-limit-notice">
			<Spinner inline size="sm" decorative />
			<span>{m.rateLimitWaiting()}</span>
		</div>
	{/if}
</div>

<style>
	/* 待ちは1分ほど続くので、タブ・投稿ボタン・下のナビに重ねず、下の要素も押せるようにする。 */
	.rate-limit-region {
		position: fixed;
		/* 投稿完了などの一時通知（40）の下。 */
		z-index: 39;
		inset-block-start: calc(12px + env(safe-area-inset-top));
		inset-inline: 12px;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.rate-limit-notice {
		box-sizing: border-box;
		max-inline-size: 460px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 14px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
		color: var(--text);
		font-size: 13px;
		line-height: 1.6;
	}
	@media (max-width: 767px) {
		.rate-limit-region {
			inset-block: auto calc(82px + env(safe-area-inset-bottom));
			inset-inline: 12px 84px;
		}
	}
</style>
