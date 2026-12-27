<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';

	/** 英語表示のときだけ出す断り文（NEWS-13）。日本語の辞書は空なので何も出ない。 */
	const note = $derived(m.newsLanguageNote());
</script>

{#if note}<p class="news-language-note">{note}</p>{/if}

<style>
	.news-language-note {
		margin: 0 0 12px;
		color: var(--text-muted);
		font-size: 13px;
		line-height: 1.55;
	}
</style>
