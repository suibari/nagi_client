<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import Button from '../Button.svelte';
	import Icon from '../shell/Icon.svelte';

	/**
	 * 季節イベントの結果のリンクをシェアする（SEASON-14）。どのイベントでも
	 * 「Nagiでシェア」「Blueskyでシェア」「リンクをコピー」の3つにそろえる。
	 */
	let { url, text, onshared }: { url: string; text: string; onshared?: () => void } = $props();
	let copied = $state(false);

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
	{#if $session}
		<Button variant="primary" onclick={shareToNagi}>
			<Icon name="nagi" size={18} />{m.seasonalShareNagi()}
		</Button>
	{/if}
	<Button variant="secondary" onclick={shareToBluesky}>
		<Icon name="bluesky" size={18} />{m.seasonalShareBluesky()}
	</Button>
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
