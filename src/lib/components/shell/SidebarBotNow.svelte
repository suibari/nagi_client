<script lang="ts">
	import { onMount } from 'svelte';
	import BotNowContent from '$lib/bot-now/BotNowContent.svelte';
	import { botNow } from '$lib/bot-now/bot-now.svelte';

	/** 右サイドバーの「いまのbotたん」（UI-14）。 */

	// 右サイドバーは 1180px 未満で CSS により消える（shell.css）。見えない幅では取得しない。
	const WIDE = '(min-width: 1180px)';

	let wide = $state(false);

	onMount(() => botNow.watch(WIDE, (matches) => (wide = matches)));
</script>

{#if wide && (botNow.sprite || !botNow.settled)}
	<BotNowContent sprite={botNow.sprite} hour={botNow.hour} />
{/if}
