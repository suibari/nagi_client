<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import Button from '../Button.svelte';
	import Icon from '../shell/Icon.svelte';

	/**
	 * 季節イベントの結果のリンクをシェアする。
	 * - compose: Nagi・Bluesky の投稿欄とリンクのコピー（アドカレのカードと同じ3つ。ふりかえり）
	 * - sheet: 端末の共有シートとリンクのコピー（おみくじ、SEASON-12）。共有シートが無ければコピーだけ
	 */
	let {
		url,
		text,
		mode = 'compose',
		onshared,
	}: { url: string; text: string; mode?: 'compose' | 'sheet'; onshared?: () => void } = $props();
	let copied = $state(false);
	const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

	async function shareSheet() {
		try {
			await navigator.share({ text, url });
		} catch {
			// キャンセルされたときも何もしない。
		}
	}

	function shareToNagi() {
		composerHost.showWithText(`${text}\n${url}`);
		onshared?.();
	}

	function shareToBluesky() {
		window.open(
			`https://bsky.app/intent/compose?text=${encodeURIComponent(`${text}\n${url}`)}`,
			'_blank',
			'noopener',
		);
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
</script>

<div class="actions">
	{#if mode === 'sheet'}
		{#if canShare}
			<Button variant="primary" onclick={shareSheet}>
				<Icon name="share" size={18} />{m.hatsunagiShare()}
			</Button>
		{/if}
	{:else if $session}
		<Button variant="primary" onclick={shareToNagi}>
			<Icon name="nagi" size={18} />{m.seasonalShareNagi()}
		</Button>
	{/if}
	{#if mode === 'compose'}
		<Button variant="secondary" onclick={shareToBluesky}>
			<Icon name="bluesky" size={18} />{m.seasonalShareBluesky()}
		</Button>
	{/if}
	<Button variant="ghost" onclick={copyLink}>
		<Icon name={copied ? 'check' : 'link'} size={18} />{copied
			? m.seasonalLinkCopied()
			: m.seasonalCopyLink()}
	</Button>
</div>

<style>
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
</style>
