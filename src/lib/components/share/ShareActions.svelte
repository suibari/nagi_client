<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import {
		blueskyShareUrl,
		shareBody,
		trackShareClick,
		xShareUrl,
		type ShareDestination,
		type ShareKind,
	} from '$lib/share/share';
	import Button from '../Button.svelte';
	import Icon from '../shell/Icon.svelte';

	/** シェアの操作（UI-13）。計測は SEO-12。 */
	let {
		url,
		text,
		kind,
		onshared,
	}: {
		url: string;
		text: string;
		kind: ShareKind;
		/** 「Nagiでシェア」で投稿欄やログインへ移るとき。ダイアログを閉じるのに使う。 */
		onshared?: () => void;
	} = $props();
	let copied = $state(false);

	const track = (destination: ShareDestination) =>
		trackShareClick(destination, kind, page.route.id);

	function shareToNagi() {
		track('nagi');
		if ($session) composerHost.showWithText(shareBody(text, url));
		else void goto('/login', { state: { loginReason: 'share' } }).catch(() => undefined);
		onshared?.();
	}

	function openIntent(destination: 'bluesky' | 'x') {
		track(destination);
		window.open(
			destination === 'bluesky' ? blueskyShareUrl(text, url) : xShareUrl(text, url),
			'_blank',
			'noopener',
		);
	}

	async function copyLink() {
		track('copy_link');
		try {
			await navigator.clipboard.writeText(url);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			copied = false;
		}
	}
</script>

<div class="share-actions" role="group" aria-label={m.shareActionsLabel()}>
	<Button variant="primary" onclick={shareToNagi}>
		<Icon name="nagi" size={18} />{m.shareOnNagi()}
	</Button>
	<Button variant="secondary" onclick={() => openIntent('bluesky')}>
		<Icon name="bluesky" size={18} />{m.shareOnBluesky()}
	</Button>
	<Button variant="secondary" onclick={() => openIntent('x')}>
		<Icon name="x" size={18} />{m.shareOnX()}
	</Button>
	<Button variant="ghost" onclick={copyLink}>
		<Icon name={copied ? 'check' : 'link'} size={18} />{copied
			? m.shareLinkCopied()
			: m.shareCopyLink()}
	</Button>
</div>

<style>
	.share-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
</style>
