<script lang="ts">
	import type { BotSpriteView } from '$lib/api/types';
	import Icon from '$lib/components/shell/Icon.svelte';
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
	<!-- 押すと広がることを示す。展開した枠の畳むボタン（同じ山形を上向きにしたもの）と対にする。 -->
	<span class="bot-now-strip-expand" aria-hidden="true"><Icon name="chevronDown" size={14} /></span>
</button>

<style>
	.bot-now-strip {
		position: relative;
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
	.bot-now-strip-expand {
		position: absolute;
		right: 6px;
		bottom: 6px;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: 999px;
		/* 空の色は時刻で変わるので、どの空の上でも読めるよう背景色を固定して重ねる。 */
		background: rgb(255 255 255 / 0.85);
		color: #3a4a5c;
	}
	.bot-now-strip:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
