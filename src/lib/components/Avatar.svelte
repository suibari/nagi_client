<script lang="ts">
	import { APPVIEW_URL } from '$lib/api/appview';
	import { onImageError, thumbnailUrl } from '$lib/media/thumbnail';
	let {
		actor,
		size,
	}: {
		actor?: { displayName?: string; handle?: string; avatar?: string };
		size?: 'small' | 'large';
	} = $props();
	let original = $derived(
		actor?.avatar
			? actor.avatar.startsWith('/')
				? APPVIEW_URL + actor.avatar
				: actor.avatar
			: undefined,
	);
	// MEDIA-07
	let thumbnail = $derived(
		actor?.avatar
			? thumbnailUrl(actor.avatar, size === 'large' ? 'avatar' : 'avatar_thumbnail')
			: undefined,
	);
	let failedThumbnail = $state<string>();
	let src = $derived(thumbnail && thumbnail !== failedThumbnail ? thumbnail : original);
	let initial = $derived(
		actor?.displayName?.slice(0, 1) ?? actor?.handle?.slice(0, 1)?.toUpperCase() ?? '○',
	);
</script>

<span class="avatar" class:small={size === 'small'} class:large={size === 'large'}>
	{#if src}<img
			{src}
			alt=""
			loading="lazy"
			{@attach onImageError(() => {
				if (src === thumbnail) failedThumbnail = thumbnail;
			})}
		/>{:else}{initial}{/if}
</span>
