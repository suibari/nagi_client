<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import type { CardRarity } from '$lib/api/types';
	import {
		CARD_SPARKLE_SPOTS,
		CARD_TILT_REST,
		cardLighting,
		cardSheen,
		cardSwayAt,
		cardTiltAt,
		type CardTilt,
	} from '$lib/cards/tilt';

	let {
		rarity,
		interactive = true,
		sway = false,
		size = 'grid',
		children,
	}: {
		/** 表を見せているカードのレア度。未所持など表を見せないときは渡さない（光らせない）。 */
		rarity?: CardRarity;
		/** 指・マウスで傾ける。false のときは傾きを中央へ戻す。 */
		interactive?: boolean;
		/** 操作できない場面（カットイン）で、ゆっくり揺らして光を流す。 */
		sway?: boolean;
		/** AffirmationCard の size と合わせる。full は1枚を大きく出す幅に揃える。 */
		size?: 'grid' | 'full';
		children: Snippet;
	} = $props();

	const sheen = $derived(rarity ? cardSheen(rarity) : undefined);

	let el = $state<HTMLDivElement>();
	let tilt = $state<CardTilt>(CARD_TILT_REST);
	let swayTilt = $state<CardTilt>(CARD_TILT_REST);
	let active = $state(false);
	let reduceMotion = $state(false);
	let frame = 0;
	let pending: { x: number; y: number } | undefined;

	onMount(() => {
		if (typeof window.matchMedia !== 'function') return;
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		reduceMotion = query.matches;
		const onChange = () => {
			reduceMotion = query.matches;
			if (reduceMotion) rest();
		};
		query.addEventListener?.('change', onChange);
		return () => {
			query.removeEventListener?.('change', onChange);
			cancelAnimationFrame(frame);
		};
	});

	$effect(() => {
		if (!interactive) rest();
	});

	const canTilt = $derived(interactive && !reduceMotion);
	const swaying = $derived(sway && !reduceMotion);
	// 光と影を毎フレーム同じ傾きから求めるため、揺らしも CSS アニメーションでなくここで回す。
	$effect(() => {
		if (!swaying) return;
		let id = 0;
		const start = performance.now();
		const loop = (now: number) => {
			swayTilt = cardSwayAt(now - start);
			id = requestAnimationFrame(loop);
		};
		id = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(id);
	});

	const current = $derived(active || !swaying ? tilt : swayTilt);
	const lit = $derived(active || swaying);
	const light = $derived(cardLighting(current));
	// 中央に戻ったら style から外し、動きを減らす設定の CSS に任せる。
	const tiltTransform = $derived(
		current.rx || current.ry ? `rotateX(${current.rx}deg) rotateY(${current.ry}deg)` : undefined,
	);

	// 字の箔（累計のプリズムの名前）へ傾きを渡す。継承する変数にするとカードの中身すべてが毎フレーム
	// 再計算されるので、印の付いた要素にだけ直に書く。
	$effect(() => {
		const { gx, gy } = light.foilText;
		if (!el) return;
		for (const node of el.querySelectorAll<HTMLElement>('[data-tilt-foil]')) {
			node.style.setProperty('--foil-gx', String(gx));
			node.style.setProperty('--foil-gy', String(gy));
		}
	});

	// pointermove は1フレームに何度も来るので、描画1回ぶんにまとめて getBoundingClientRect を減らす。
	function move(e: PointerEvent) {
		if (!canTilt || !el) return;
		pending = { x: e.clientX, y: e.clientY };
		active = true;
		if (frame) return;
		frame = requestAnimationFrame(() => {
			frame = 0;
			if (!pending || !el || !active) return;
			tilt = cardTiltAt(el.getBoundingClientRect(), pending.x, pending.y);
		});
	}

	function rest() {
		active = false;
		pending = undefined;
		tilt = CARD_TILT_REST;
	}

	function release(e: PointerEvent) {
		// マウスは離れるまでホバーで追う。指は離したら戻す。
		if (e.pointerType !== 'mouse') rest();
	}
</script>

<div
	class="tilt-wrap card-paper size-{size} rarity-{rarity?.toLowerCase() ?? 'none'}"
	role="presentation"
	class:can-tilt={canTilt}
	class:lit
	bind:this={el}
	onpointerenter={move}
	onpointerdown={move}
	onpointermove={move}
	onpointerup={release}
	onpointerleave={rest}
	onpointercancel={rest}
>
	{#if rarity}
		<div class="shadow" aria-hidden="true" style:transform={light.shadow}></div>
	{/if}
	<div class="tilt" style:transform={tiltTransform}>
		{#if rarity}
			<div class="edge" aria-hidden="true" style:transform={light.edge}></div>
		{/if}
		{@render children()}
		{#if sheen}
			{#if sheen.holo !== 'none'}
				<div class="frame-foil foil-{sheen.holo}" aria-hidden="true">
					<i class="frame-band" style:transform={light.foilBand}></i>
				</div>
				<div class="foil foil-{sheen.holo}" aria-hidden="true">
					<div class="foil-spot" style:transform={light.foilSpot}>
						<i class="foil-band" style:transform={light.foilBand}></i>
					</div>
				</div>
			{/if}
			{#each CARD_SPARKLE_SPOTS.slice(0, sheen.sparkle) as spot, i (i)}
				<i
					class="spark spark-{i % 3}"
					aria-hidden="true"
					style={`left: ${spot.x}%; top: ${spot.y}%; animation-delay: ${-(i * 0.37) % 1.8}s`}
				></i>
			{/each}
			<div class="glare" aria-hidden="true">
				<i class="glare-spot" style:transform={light.glare}></i>
			</div>
			<div class="bevel" aria-hidden="true"></div>
			<div class="rim" aria-hidden="true">
				<i class="rim-light" style:transform={light.glare}></i>
			</div>
		{/if}
	</div>
</div>

<style>
	.tilt-wrap {
		position: relative;
		isolation: isolate;
		perspective: 900px;
		/* 縦のスクロールはブラウザへ任せる。縦に払うと pointercancel で傾きが戻る。 */
		touch-action: pan-y;
		--edge-tone: var(--card-rarity-n);
	}
	.tilt-wrap.rarity-r {
		--edge-tone: var(--card-rarity-r);
	}
	.tilt-wrap.rarity-sr {
		--edge-tone: var(--card-rarity-sr);
	}
	.tilt-wrap.rarity-ur {
		--edge-tone: var(--card-rarity-ur);
	}
	.tilt-wrap.rarity-aar {
		--edge-tone: var(--card-rarity-aar);
	}
	.tilt-wrap.size-full {
		inline-size: min(100%, 300px);
		margin-inline: auto;
	}
	/* 中の AffirmationCard を外枠いっぱいにする。光の層と大きさを揃えるため。 */
	.tilt-wrap.size-full :global(.card.size-full) {
		inline-size: 100%;
	}

	/*
	 * 動かすのは transform だけにする。グラデーションや影の値を毎フレーム変えると
	 * 全面を描き直すことになり、スマホで指に遅れる。光の層は大きめの板を動かす。
	 */
	.tilt,
	.shadow,
	.edge,
	.foil-spot,
	.foil-band,
	.glare-spot,
	.rim-light {
		transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.lit :is(.tilt, .shadow, .edge, .foil-spot, .foil-band, .glare-spot, .rim-light) {
		transition-duration: 0.08s;
		transition-timing-function: linear;
	}
	.can-tilt :is(.tilt, .shadow, .edge, .foil-spot, .foil-band, .glare-spot, .rim-light) {
		will-change: transform;
	}

	/* 机に落ちる影。傾かない層に置き、光源（指）の反対側へずれる。 */
	.shadow {
		position: absolute;
		inset: 6% 8% 2%;
		z-index: 0;
		border-radius: var(--radius-s);
		background: rgb(8 16 24 / 0.5);
		filter: blur(12px);
		pointer-events: none;
	}
	.tilt {
		position: relative;
		z-index: 1;
		isolation: isolate;
		border-radius: var(--radius-s);
	}
	/* 板の厚み。裏に同じ形を1枚重ね、光源の反対側の縁からのぞかせる。 */
	.edge {
		position: absolute;
		inset: 0;
		z-index: -1;
		border-radius: inherit;
		background: linear-gradient(
			to bottom,
			color-mix(in srgb, var(--edge-tone) 35%, #c3ced4),
			color-mix(in srgb, var(--edge-tone) 45%, #8d9ba3)
		);
		box-shadow: 0 0 0 0.5px rgb(0 0 0 / 0.18);
		pointer-events: none;
	}

	.foil,
	.frame-foil,
	.glare,
	.bevel,
	.rim {
		position: absolute;
		inset: 0;
		z-index: 2;
		overflow: hidden;
		border-radius: inherit;
		pointer-events: none;
	}
	.foil-spot,
	.foil-band,
	.glare-spot,
	.rim-light {
		position: absolute;
	}

	/*
	 * 箔。全面に虹を敷かず、指の側の一部分だけを光らせる。光る場所（foil-spot）の中で
	 * 虹の帯（foil-band）を速く流し、角度で色が変わって見せる。白い面では足し合わせる
	 * 合成が効かないため、掛け合わせで色を乗せる。
	 */
	.foil {
		mix-blend-mode: multiply;
		opacity: var(--foil-rest);
		transition: opacity 0.3s;
	}
	.foil-spot {
		inset: -50%;
		mask-image: radial-gradient(closest-side, #000 4%, transparent 28%);
	}
	.foil-band {
		inset-block: 0;
		inset-inline-start: -100%;
		inline-size: 300%;
		background:
			repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.55) 0 1px, transparent 1px 4px),
			repeating-linear-gradient(
				110deg,
				#ff9ac8 0%,
				#ffd98a 2.5%,
				#9af0c8 5%,
				#8ccaff 7.5%,
				#c9a2ff 10%,
				#ff9ac8 12.5%
			);
	}
	/*
	 * 虹は AAR（prism）だけ。SR・UR は同じ層を、レア度の色1色の明暗の帯に替える。
	 * --edge-tone は外枠のレア度のクラスで決まる。
	 */
	.foil-soft .foil-band,
	.foil-strong .foil-band,
	.frame-foil.foil-soft .frame-band,
	.frame-foil.foil-strong .frame-band {
		background:
			repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.55) 0 1px, transparent 1px 4px),
			repeating-linear-gradient(
				110deg,
				color-mix(in srgb, var(--edge-tone) 70%, #000) 0%,
				var(--edge-tone) 3%,
				color-mix(in srgb, var(--edge-tone) 30%, #fff) 6%,
				var(--edge-tone) 9%,
				color-mix(in srgb, var(--edge-tone) 70%, #000) 12.5%
			);
	}
	.tilt-wrap:not(.rarity-aar) .spark {
		--spark-glow: var(--edge-tone);
	}
	/* 文字の上で膜に見えない濃さに抑える（字の読みやすさが先）。 */
	.foil-soft {
		--foil-rest: 0;
		--foil-lit: 0.2;
	}
	.foil-strong {
		--foil-rest: 0.05;
		--foil-lit: 0.26;
	}
	.foil-prism {
		--foil-rest: 0.08;
		--foil-lit: 0.32;
	}
	.lit .foil {
		opacity: var(--foil-lit);
	}

	/*
	 * 縁のホロ（レア度の全体の光り方）。縁の帯だけを残すマスクの中で光の帯を傾きに合わせて流す。
	 * 文字のある内側には掛けないので、強くしても字は読める。
	 */
	.frame-foil {
		padding: 3.6%;
		mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
		mask-clip: content-box, border-box;
		mask-composite: exclude;
		opacity: var(--frame-rest);
		transition: opacity 0.3s;
	}
	.frame-band {
		position: absolute;
		inset-block: 0;
		inset-inline-start: -100%;
		inline-size: 300%;
		background:
			repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.7) 0 1px, transparent 1px 3px),
			repeating-linear-gradient(
				110deg,
				#ff5fa8 0%,
				#ffc23d 2.5%,
				#3fe0a0 5%,
				#3fa8ff 7.5%,
				#a46bff 10%,
				#ff5fa8 12.5%
			);
	}
	.frame-foil.foil-soft {
		--frame-rest: 0.4;
		--frame-lit: 0.75;
	}
	.frame-foil.foil-strong {
		--frame-rest: 0.55;
		--frame-lit: 0.9;
	}
	.frame-foil.foil-prism {
		--frame-rest: 0.7;
		--frame-lit: 1;
	}
	.lit .frame-foil {
		opacity: var(--frame-lit);
	}
	/* きらめき。縁に沿って置いた4点の星が、ずれた拍子で瞬く。数はレア度で増える。 */
	.spark {
		position: absolute;
		z-index: 3;
		inline-size: 3.4%;
		aspect-ratio: 1;
		translate: -50% -50%;
		background: white;
		clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
		filter: drop-shadow(0 0 2px var(--spark-glow)) drop-shadow(0 0 4px var(--spark-glow));
		pointer-events: none;
		animation: card-twinkle 1.8s ease-in-out infinite;
	}
	.spark-0 {
		--spark-glow: #5fd8ff;
	}
	.spark-1 {
		--spark-glow: #ff7ac8;
	}
	.spark-2 {
		--spark-glow: #ffc94a;
	}
	@keyframes card-twinkle {
		0%,
		100% {
			opacity: 0.15;
			scale: 0.5;
		}
		50% {
			opacity: 1;
			scale: 1.15;
		}
	}

	/* 光源（指）の側を明るく、反対側を少し暗くする。白い面でも傾きが分かるようにする。 */
	.glare {
		opacity: 0;
		transition: opacity 0.3s;
	}
	.glare-spot {
		inset: -50%;
		background: radial-gradient(
			closest-side,
			rgb(255 255 255 / 0.35),
			rgb(255 255 255 / 0) 30%,
			rgb(30 45 60 / 0) 60%,
			rgb(30 45 60 / 0.07) 100%
		);
	}
	.lit .glare {
		opacity: 1;
	}

	/* 縁の面取り。上と左の縁を明るく、下と右を暗くして板の角を立てる。 */
	.bevel {
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.9),
			inset 1px 0 0 rgb(255 255 255 / 0.6),
			inset 0 -1px 0 rgb(0 0 0 / 0.14),
			inset -1px 0 0 rgb(0 0 0 / 0.08);
	}
	/* 縁の光。縁の輪だけを残すマスクの中で、光源側に光の板を動かす。 */
	.rim {
		padding: 2px;
		mask-image: linear-gradient(#000 0 0), linear-gradient(#000 0 0);
		mask-clip: content-box, border-box;
		mask-composite: exclude;
		opacity: 0.35;
		transition: opacity 0.3s;
	}
	.rim-light {
		inset: -50%;
		background: radial-gradient(closest-side, rgb(255 255 255 / 0.95), transparent 45%);
	}
	.lit .rim {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.tilt {
			transform: none;
			transition: none;
		}
		.spark {
			animation: none;
			opacity: 0.8;
		}
	}
</style>
