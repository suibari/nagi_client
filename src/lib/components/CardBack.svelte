<script lang="ts" module>
	/*
	 * 渦の腕。対数らせん r = r0·e^(kθ) を、角度をずらした2本の縁で挟んだ帯として描く。
	 * 形は固定なので、モジュールで一度だけ組み立てる。座標はカードの比率（59:86）。
	 */
	const CX = 29.5;
	const CY = 43;
	const ARMS = 12;
	const R0 = 1.6;
	const K = 0.36;
	const TURN = Math.PI * 3.1;
	const WIDTH = 0.21;

	function spiralPoint(theta: number, phase: number): string {
		const r = R0 * Math.exp(K * theta);
		const x = CX + r * Math.cos(theta + phase);
		const y = CY + r * Math.sin(theta + phase) * 1.08;
		return `${x.toFixed(2)},${y.toFixed(2)}`;
	}

	function arm(index: number): string {
		const phase = (Math.PI * 2 * index) / ARMS;
		const steps = 36;
		const outer: string[] = [];
		const inner: string[] = [];
		for (let i = 0; i <= steps; i++) {
			const theta = (TURN * i) / steps;
			outer.push(spiralPoint(theta, phase));
			inner.push(spiralPoint(theta, phase + WIDTH * (Math.PI * 2) * (1 / ARMS) * 4));
		}
		return `M${outer.join('L')}L${inner.reverse().join('L')}Z`;
	}

	const ARM_PATHS = Array.from({ length: ARMS }, (_, i) => arm(i));
</script>

<script lang="ts">
	/**
	 * 全肯定カードの裏面。親の箱いっぱいに広がるので、大きさと角丸は親が決める
	 * （border-radius: inherit）。FAB と、引いた瞬間のフリップ演出の両方がこれを使う。
	 * 「押す前に見えているもの」と「めくれるもの」が同じ絵であることに意味があるので、
	 * 片方だけ変えないこと。
	 */
	let {
		/** botたんの大きさ。親の幅に対する割合で指定する。 */
		mark = '46%',
		/** 内枠と四隅の飾り。小さく描くときは線が団子になるので落とす。 */
		frame = true,
	}: { mark?: string; frame?: boolean } = $props();
</script>

<span class="card-back" class:framed={frame} style="--card-back-mark: {mark}" aria-hidden="true">
	<svg class="card-back-vortex" viewBox="0 0 59 86" preserveAspectRatio="xMidYMid slice">
		{#each ARM_PATHS as d, i (i)}
			<path {d} />
		{/each}
	</svg>
	<span class="card-back-glow"></span>
	{#if frame}
		<span class="card-back-frame"></span>
		<i class="card-back-corner corner-tl"></i>
		<i class="card-back-corner corner-tr"></i>
		<i class="card-back-corner corner-bl"></i>
		<i class="card-back-corner corner-br"></i>
	{/if}
	<span class="card-back-medallion">
		<span class="card-back-mark"></span>
	</span>
</span>

<style>
	/*
	 * TCG の裏面への敬意を込めた構図（CARD-18）：地いっぱいの渦、中央の楕円の紋章、二重の内枠。
	 * 地色はテーマのブランド色のまま、渦と紋章の縁取りで印刷物らしい奥行きを足す。
	 */
	.card-back {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border-radius: inherit;
		/* 小さく描くときは親が --card-back-border を細くする。 */
		border: var(--card-back-border, 2px) solid var(--accent-border);
		background:
			radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.18), transparent 55%),
			linear-gradient(rgb(6 18 30 / 0.32), rgb(6 18 30 / 0.32)), var(--brand-gradient);
		overflow: hidden;
		container-type: inline-size;
	}
	.card-back > * {
		position: absolute;
	}
	.card-back-vortex {
		inset: 0;
		inline-size: 100%;
		block-size: 100%;
	}
	.card-back-vortex path {
		fill: rgb(4 14 26 / 0.3);
		stroke: rgb(255 255 255 / 0.16);
		stroke-width: 0.25;
	}
	/* 渦の中心から外へ、ほんのり明るく抜ける光。 */
	.card-back-glow {
		inset: 0;
		background: radial-gradient(
			ellipse 46% 34% at 50% 50%,
			rgb(255 255 255 / 0.28),
			transparent 70%
		);
	}
	/*
	 * 二重の内枠。inset の % は上下が高さ基準・左右が幅基準で不揃いになる。margin の % は
	 * すべて幅基準なので、縦長のカードでも枠の余白が四辺で揃う。
	 */
	.card-back-frame {
		inset: 0;
		margin: 5.5%;
		border: 1px solid rgb(255 235 190 / 0.75);
		border-radius: 4px;
		box-shadow:
			inset 0 0 0 2px rgb(6 18 30 / 0.35),
			inset 0 0 0 3px rgb(255 235 190 / 0.45);
	}
	.card-back-corner {
		inline-size: 7cqi;
		aspect-ratio: 1;
		background: rgb(255 235 190 / 0.9);
		clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
		filter: drop-shadow(0 0 2px rgb(255 235 190 / 0.7));
	}
	.corner-tl {
		inset-block-start: calc(5.5cqi - 3.5cqi);
		inset-inline-start: calc(5.5cqi - 3.5cqi);
	}
	.corner-tr {
		inset-block-start: calc(5.5cqi - 3.5cqi);
		inset-inline-end: calc(5.5cqi - 3.5cqi);
	}
	.corner-bl {
		inset-block-end: calc(5.5cqi - 3.5cqi);
		inset-inline-start: calc(5.5cqi - 3.5cqi);
	}
	.corner-br {
		inset-block-end: calc(5.5cqi - 3.5cqi);
		inset-inline-end: calc(5.5cqi - 3.5cqi);
	}
	/* 中央の紋章。楕円の台座に、外側の細い縁と内側の点線の輪を重ねる。 */
	.card-back-medallion {
		position: relative;
		display: grid;
		place-items: center;
		inline-size: 66%;
		aspect-ratio: 0.82;
		border-radius: 50%;
		border: 1.5px solid rgb(255 235 190 / 0.85);
		background: radial-gradient(
			ellipse at 50% 42%,
			color-mix(in srgb, var(--color-primary) 55%, white) 0%,
			color-mix(in srgb, var(--color-primary) 70%, black) 72%
		);
		box-shadow:
			0 0 0 3px rgb(6 18 30 / 0.4),
			0 0 0 4px rgb(255 235 190 / 0.5),
			0 0 18px rgb(255 255 255 / 0.25),
			inset 0 0 14px rgb(0 0 0 / 0.35);
	}
	.card-back-medallion::before {
		content: '';
		position: absolute;
		inset: 6%;
		border-radius: 50%;
		border: 1px dashed rgb(255 235 190 / 0.55);
	}
	.card-back:not(.framed) .card-back-medallion {
		inline-size: 74%;
		border-width: 1px;
		box-shadow:
			0 0 0 1.5px rgb(6 18 30 / 0.4),
			inset 0 0 6px rgb(0 0 0 / 0.35);
	}
	.card-back:not(.framed) .card-back-medallion::before {
		display: none;
	}
	/* botたんは線画 PNG なので、透過をマスクにして裏面の地色に馴染む一色で塗る。 */
	.card-back-mark {
		inline-size: calc(var(--card-back-mark) / 0.66);
		max-inline-size: 78%;
		aspect-ratio: 381 / 464;
		background-color: var(--text-on-accent);
		-webkit-mask: url('/bot_icon_trans.png') center / contain no-repeat;
		mask: url('/bot_icon_trans.png') center / contain no-repeat;
		filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.35));
	}
</style>
