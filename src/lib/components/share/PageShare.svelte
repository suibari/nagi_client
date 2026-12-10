<script lang="ts">
	import type { ShareKind } from '$lib/share/share';
	import ShareActions from './ShareActions.svelte';

	/** 読み物のページの末尾に置くシェアの操作（UI-13）。 */
	let {
		heading,
		url,
		text,
		kind,
	}: { heading: string; url: string; text: string; kind: ShareKind } = $props();
	const headingId = $props.id();
</script>

<section class="page-share" aria-labelledby={headingId}>
	<h2 id={headingId}>{heading}</h2>
	<ShareActions {url} {text} {kind} />
</section>

<style>
	.page-share {
		display: grid;
		gap: 10px;
		min-inline-size: 0;
		margin-block-start: 24px;
		padding-block-start: 16px;
		border-block-start: 1px solid var(--line);
	}
	@media (max-width: 767px) {
		/* ページ末尾に来ても、浮かぶ投稿ボタン（56px）の上までスクロールできるようにする。 */
		.page-share:last-child {
			padding-block-end: 72px;
		}
	}
	h2 {
		margin: 0;
		color: var(--text-strong);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.04em;
	}
</style>
