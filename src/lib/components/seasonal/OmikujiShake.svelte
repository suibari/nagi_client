<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { toKanjiNumber } from '$lib/seasonal/omikuji';

	/**
	 * おみくじを引く演出（SEASON-09）。箱を振る → 傾けて棒が出る → onfinish で紙へ。
	 * 結果（number）が届くまでは振り続け、届いても振るのは最低 MIN_SHAKE_MS。
	 * 動きを減らす設定では、結果が届きしだい演出を飛ばす。
	 */
	let { number, onfinish }: { number?: number; onfinish: () => void } = $props();

	const MIN_SHAKE_MS = 1400;
	type Phase = 'shaking' | 'turning' | 'stick' | 'done';
	let phase = $state<Phase>('shaking');
	let reduced = false;
	let shookEnough = false;
	const timers: ReturnType<typeof setTimeout>[] = [];
	const after = (ms: number, run: () => void) => timers.push(setTimeout(run, ms));

	/**
	 * 振っている間の振動（SEASON-09）。箱が揺れる周期（380ms）に合わせて短く震わせる。
	 * vibrate を持たない端末（iOS の Safari など）では何もしない。
	 */
	let buzz: ReturnType<typeof setInterval> | undefined;
	const vibrate = (pattern: number | number[]) => {
		if (!reduced && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
			navigator.vibrate(pattern);
	};
	function stopBuzz() {
		if (buzz) clearInterval(buzz);
		buzz = undefined;
		vibrate(0);
	}

	onMount(() => {
		reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (!reduced) {
			vibrate([40, 50, 60]);
			buzz = setInterval(() => vibrate([40, 50, 60]), 380);
		}
		after(reduced ? 0 : MIN_SHAKE_MS, () => {
			shookEnough = true;
			advance();
		});
	});
	onDestroy(() => {
		timers.forEach(clearTimeout);
		stopBuzz();
	});

	$effect(() => {
		if (number !== undefined) advance();
	});

	function advance() {
		if (phase !== 'shaking' || !shookEnough || number === undefined) return;
		if (reduced) return finish();
		stopBuzz();
		phase = 'turning';
		// 棒が出る瞬間に、ひとつだけ強めに。
		after(480, () => vibrate(90));
		after(480, () => (phase = 'stick'));
		after(1700, finish);
	}

	function finish() {
		if (phase === 'done') return;
		phase = 'done';
		timers.forEach(clearTimeout);
		stopBuzz();
		onfinish();
	}

	const label = $derived(
		number === undefined
			? ''
			: i18n.locale === 'ja'
				? `第${toKanjiNumber(number)}番`
				: m.hatsunagiStickNumber({ number: String(number) }),
	);
</script>

<div class="veil" role="dialog" aria-modal="true" aria-label={m.hatsunagiShaking()}>
	<div class="stage phase-{phase}">
		<p class="lead" role="status">{phase === 'stick' ? label : m.hatsunagiShaking()}</p>
		<div class="box" aria-hidden="true">
			<svg viewBox="0 0 120 230" class="box-svg">
				<!-- 六角柱の箱。正面と左右の面、上の面と穴。 -->
				<polygon class="side left" points="10,30 30,18 30,222 10,210" />
				<polygon class="side right" points="110,30 90,18 90,222 110,210" />
				<rect class="front" x="30" y="18" width="60" height="204" />
				<polygon class="top" points="30,18 90,18 110,30 90,42 30,42 10,30" />
				<ellipse class="hole" cx="60" cy="30" rx="7" ry="3.5" />
				<line class="grain" x1="40" y1="60" x2="40" y2="210" />
				<line class="grain" x1="78" y1="40" x2="78" y2="200" />
				<rect class="label" x="44" y="64" width="32" height="110" rx="2" />
				<text class="label-text" x="60" y="92">御</text>
				<text class="label-text" x="60" y="124">神</text>
				<text class="label-text" x="60" y="156">籤</text>
			</svg>
			<div class="stick">
				<span>{label}</span>
			</div>
		</div>
	</div>
	<button type="button" class="skip" onclick={finish} disabled={number === undefined}
		>{m.hatsunagiSkip()}</button
	>
</div>

<style>
	.veil {
		position: fixed;
		inset: 0;
		z-index: 130;
		display: grid;
		place-items: center;
		align-content: center;
		gap: 24px;
		padding: 16px;
		background: rgba(30, 22, 14, 0.72);
	}
	.stage {
		display: grid;
		justify-items: center;
		gap: 24px;
	}
	/* 傾けた箱の下から棒が出るので、その分だけ下を空けておく。 */
	.box {
		margin-bottom: 120px;
	}
	.box {
		position: relative;
		inline-size: 120px;
		block-size: 230px;
		transform-origin: 50% 60%;
	}
	.box-svg {
		position: relative;
		z-index: 1;
		inline-size: 100%;
		block-size: 100%;
		overflow: visible;
	}
	.front {
		fill: var(--hatsunagi-wood);
	}
	.side.left {
		fill: var(--hatsunagi-wood-dark);
	}
	.side.right {
		fill: var(--hatsunagi-wood-dark);
		opacity: 0.85;
	}
	.top {
		fill: var(--hatsunagi-wood-light);
	}
	.hole {
		fill: #3a2814;
	}
	.grain {
		stroke: var(--hatsunagi-wood-dark);
		stroke-width: 1;
		opacity: 0.35;
	}
	.label {
		fill: var(--hatsunagi-red);
	}
	.label-text {
		fill: var(--hatsunagi-paper);
		font-family: var(--hatsunagi-mincho);
		font-size: 22px;
		font-weight: 600;
		text-anchor: middle;
		dominant-baseline: middle;
	}
	/* 棒は箱の上の穴から出る。箱と一緒に回るよう、箱の中に置く。 */
	.stick {
		position: absolute;
		left: 50%;
		top: 30px;
		z-index: 0;
		display: grid;
		place-items: start center;
		inline-size: 16px;
		block-size: 150px;
		margin-left: -8px;
		padding-top: 8px;
		border-radius: 3px;
		background: linear-gradient(90deg, #e9d3a8, #f6e7c6 45%, #e2c897);
		opacity: 0;
		transform: translateY(0);
	}
	.stick span {
		writing-mode: vertical-rl;
		font-family: var(--hatsunagi-mincho);
		font-size: 11px;
		font-weight: 600;
		color: var(--hatsunagi-red);
		letter-spacing: 0.1em;
	}
	.phase-shaking .box {
		animation: shake 380ms ease-in-out infinite;
	}
	.phase-turning .box,
	.phase-stick .box {
		transform: rotate(160deg);
		transition: transform 480ms cubic-bezier(0.3, 0.7, 0.2, 1);
	}
	.phase-stick .stick {
		opacity: 1;
		transform: translateY(-120px);
		transition:
			transform 600ms cubic-bezier(0.2, 0.8, 0.2, 1),
			opacity 120ms linear;
	}
	.lead {
		margin: 0;
		min-block-size: 1.5em;
		color: var(--hatsunagi-paper);
		font-family: var(--hatsunagi-mincho);
		font-size: 1.125rem;
		font-weight: 600;
		letter-spacing: 0.1em;
	}
	.skip {
		padding: 8px 12px;
		border: 0;
		border-radius: 8px;
		background: none;
		color: var(--hatsunagi-paper-edge);
		font-size: 0.875rem;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.skip:disabled {
		visibility: hidden;
	}
	@keyframes shake {
		0%,
		100% {
			transform: rotate(-14deg) translateY(0);
		}
		25% {
			transform: rotate(10deg) translateY(-10px);
		}
		50% {
			transform: rotate(-8deg) translateY(4px);
		}
		75% {
			transform: rotate(14deg) translateY(-6px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.phase-shaking .box {
			animation: none;
		}
	}
</style>
