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
		/** 内枠と輪。小さく描くときは線が団子になるので落とす。 */
		frame = true,
	}: { mark?: string; frame?: boolean } = $props();
</script>

<span class="card-back" class:framed={frame} style="--card-back-mark: {mark}" aria-hidden="true">
	<span class="card-back-rays"></span>
	{#if frame}
		<span class="card-back-frame"></span>
		<span class="card-back-ring"></span>
	{/if}
	<span class="card-back-mark"></span>
</span>

<style>
	/*
	 * カードの背（CARD-18）。ブランド色の地にbotたんという構図は変えず、薄い放射の地模様と
	 * 細い輪で、印刷された裏面らしさだけを足す。特定の作品の裏面には寄せない。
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
			radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.2), transparent 60%),
			var(--brand-gradient);
		overflow: hidden;
	}
	/* botたんの背後から広がる、ごく薄い放射の地模様。 */
	.card-back-rays {
		position: absolute;
		inset: 0;
		background: repeating-conic-gradient(
			from 0deg at 50% 50%,
			rgb(255 255 255 / 0.07) 0deg 4deg,
			transparent 4deg 10deg
		);
	}
	/*
	 * 内枠。inset の % は上下が高さ基準・左右が幅基準で不揃いになる。margin の % は
	 * すべて幅基準なので、縦長のカードでも枠の余白が四辺で揃う。
	 */
	.card-back-frame {
		position: absolute;
		inset: 0;
		margin: 6%;
		border: 1px solid color-mix(in srgb, var(--text-on-accent) 45%, transparent);
		border-radius: 4px;
		box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--text-on-accent) 8%, transparent);
	}
	/* botたんを囲む細い輪。 */
	.card-back-ring {
		position: absolute;
		inline-size: 70%;
		aspect-ratio: 1;
		border-radius: 50%;
		border: 1px solid color-mix(in srgb, var(--text-on-accent) 35%, transparent);
	}
	/* botたんは線画 PNG なので、透過をマスクにして裏面の地色に馴染む一色で塗る。 */
	.card-back-mark {
		position: relative;
		inline-size: var(--card-back-mark);
		aspect-ratio: 381 / 464;
		background-color: var(--text-on-accent);
		-webkit-mask: url('/bot_icon_trans.png') center / contain no-repeat;
		mask: url('/bot_icon_trans.png') center / contain no-repeat;
	}
</style>
