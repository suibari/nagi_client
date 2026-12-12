<script lang="ts">
	import { m } from '$lib/i18n/i18n.svelte';
	import Icon from './shell/Icon.svelte';

	let { kossori = false, list = false }: { kossori?: boolean; list?: boolean } = $props();
</script>

{#if kossori}
	<header class="thread-flags">
		<span class="kossori-badge" title={m.kossoriBadgeAria()} aria-label={m.kossoriBadgeAria()}
			><Icon name="hide" size={12} />{m.kossoriBadge()}</span
		>
	</header>
{:else if list}
	<!-- リスト限定は読める全員に同じ目印を出す（FEED-23・FEED-18）。 -->
	<header class="thread-flags">
		<span class="kossori-badge" title={m.listBadgeAria()} aria-label={m.listBadgeAria()}
			><Icon name="lock" size={12} />{m.listBadge()}</span
		>
	</header>
{/if}
