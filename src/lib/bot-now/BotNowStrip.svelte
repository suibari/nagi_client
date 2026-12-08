<script lang="ts">
	import type { BotSpriteView } from '$lib/api/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import BotNowStage from './BotNowStage.svelte';
	import { botNowStatusLabel } from './status';

	/**
	 * UI-17 の畳んだ帯。シーンを帯いっぱいに敷いた1枚の絵として出し、文字は出さない。
	 * sprite が無い間は読み込み中として出す。
	 */
	let { sprite, hour, onExpand }: { sprite?: BotSpriteView; hour: number; onExpand: () => void } =
		$props();

	// 絵は半分（128px → 64px）。整数分の1なのでドットの大きさがそろう。
	const SCALE = 0.5;
	const HEIGHT = 80;
	const ARC_TOP = 6;
	const ARC_BOTTOM = 52;

	const label = $derived(sprite ? botNowStatusLabel(sprite.status) : '');
</script>

<!-- 帯に文字は無いので、状態は読み上げ用の名前でだけ伝える。 -->
<button
	type="button"
	class="bot-now-strip"
	aria-expanded="false"
	aria-label={m.botNowExpand({ status: label })}
	onclick={onExpand}
>
	<BotNowStage
		{sprite}
		{hour}
		height={HEIGHT}
		arcTop={ARC_TOP}
		arcBottom={ARC_BOTTOM}
		scale={SCALE}
		alt=""
	/>
</button>

<style>
	.bot-now-strip {
		display: block;
		width: 100%;
		padding: 0;
		border: 1px solid var(--line);
		border-radius: 12px;
		overflow: hidden;
		background: transparent;
		cursor: pointer;
	}
	.bot-now-strip :global(.bot-now-stage) {
		border-radius: 0;
	}
	.bot-now-strip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
