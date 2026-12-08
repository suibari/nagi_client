<script lang="ts">
	import { onMount, tick } from 'svelte';
	import BotNowContent from './BotNowContent.svelte';
	import BotNowStrip from './BotNowStrip.svelte';
	import { botNow } from './bot-now.svelte';

	/** フィード画面の「いまのbotたん」の帯（UI-17）。右サイドバーが消える幅だけ出す。 */

	const NARROW = '(max-width: 1179px)';

	let narrow = $state(false);
	let expanded = $state(false);
	let root = $state<HTMLElement>();

	onMount(() => botNow.watch(NARROW, (matches) => (narrow = matches)));

	async function toggle(next: boolean) {
		expanded = next;
		await tick();
		// 押したボタンが入れ替わるので、入れ替わった先のボタンへフォーカスを移す。
		root?.querySelector<HTMLButtonElement>('button')?.focus();
	}
</script>

{#if narrow && (botNow.sprite || !botNow.settled)}
	<div class="bot-now-compact" bind:this={root}>
		{#if expanded}
			<BotNowContent sprite={botNow.sprite} hour={botNow.hour} onCollapse={() => toggle(false)} />
		{:else}
			<BotNowStrip sprite={botNow.sprite} hour={botNow.hour} onExpand={() => toggle(true)} />
		{/if}
	</div>
{/if}

<style>
	.bot-now-compact {
		margin: -4px 0 12px;
	}
</style>
