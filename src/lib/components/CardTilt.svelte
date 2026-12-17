<script lang="ts">
	import type { Snippet } from 'svelte';
	import { onMount } from 'svelte';
	import type { CardRarity } from '$lib/api/types';
	import { CARD_TILT_REST, cardSheen, cardTiltAt, type CardTilt } from '$lib/cards/tilt';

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
	// 中央に戻ったら style から外し、揺らすアニメーションと動きを減らす設定の CSS に任せる。
	const tiltTransform = $derived(
		tilt.rx || tilt.ry ? `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)` : undefined,
	);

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
	class="tilt-wrap size-{size}"
	role="presentation"
	class:can-tilt={canTilt}
	bind:this={el}
	onpointerenter={move}
	onpointerdown={move}
	onpointermove={move}
	onpointerup={release}
	onpointerleave={rest}
	onpointercancel={rest}
>
	<div
		class="tilt"
		class:active
		class:sway={sway && !active && !reduceMotion}
		style:transform={tiltTransform}
	>
		{@render children()}
		{#if sheen}
			{#if sheen.holo !== 'none'}
				<div class="holo holo-{sheen.holo}" aria-hidden="true">
					<i
						class="holo-band"
						style:--card-sheen={active ? (tilt.mx + tilt.my) / 200 - 0.5 : undefined}
					></i>
				</div>
			{/if}
			{#if sheen.sparkle}
				<div class="sparkle" aria-hidden="true"></div>
			{/if}
			<div class="glare" aria-hidden="true">
				<i class="glare-spot" style:--gx={(tilt.mx - 50) / 50} style:--gy={(tilt.my - 50) / 50}></i>
			</div>
		{/if}
	</div>
</div>

<style>
	.tilt-wrap {
		perspective: 900px;
		/* 縦のスクロールはブラウザへ任せる。縦に払うと pointercancel で傾きが戻る。 */
		touch-action: pan-y;
	}
	.tilt-wrap.size-full {
		inline-size: min(100%, 300px);
		margin-inline: auto;
	}
	/* 中の AffirmationCard を外枠いっぱいにする。光の層と大きさを揃えるため。 */
	.tilt-wrap.size-full :global(.card.size-full) {
		inline-size: 100%;
	}
	.tilt {
		position: relative;
		border-radius: var(--radius-s);
		/* 傾きは style で直に渡す。継承する変数にするとカードの中身まで毎フレーム再計算される。 */
		transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.can-tilt .tilt {
		will-change: transform;
	}
	.tilt.active {
		transition: transform 0.08s linear;
	}
	.tilt.sway {
		animation: card-sway 5s ease-in-out infinite;
	}
	/* 揺らしている間も帯が滑らかに流れるよう、補間できる型で登録する。 */
	@property --card-sheen {
		syntax: '<number>';
		inherits: true;
		initial-value: 0;
	}
	@keyframes card-sway {
		0%,
		100% {
			transform: rotateX(4deg) rotateY(-8deg);
			--card-sheen: -0.3;
		}
		50% {
			transform: rotateX(-3deg) rotateY(8deg);
			--card-sheen: 0.3;
		}
	}

	/*
	 * 光の層は大きめの板を transform で動かすだけにする。グラデーションの位置を毎フレーム
	 * 変えると全面を描き直すことになり、スマホで指に遅れる。
	 */
	.holo,
	.sparkle,
	.glare {
		position: absolute;
		inset: 0;
		z-index: 2;
		overflow: hidden;
		border-radius: inherit;
		pointer-events: none;
	}
	.holo-band,
	.glare-spot {
		position: absolute;
		will-change: transform;
	}
	/* 傾きに合わせて虹の帯が流れる。 */
	.holo {
		mix-blend-mode: var(--card-holo-blend);
		opacity: var(--holo-rest);
		transition: opacity 0.3s;
	}
	.holo-band {
		inset-block: 0;
		inset-inline-start: -100%;
		inline-size: 300%;
		background: repeating-linear-gradient(
			115deg,
			transparent 0%,
			rgb(255 140 190 / 0.6) 32%,
			rgb(255 225 130 / 0.6) 41%,
			rgb(130 240 200 / 0.6) 50%,
			rgb(130 200 255 / 0.6) 59%,
			rgb(195 150 255 / 0.6) 68%,
			transparent 100%
		);
		/* 板の幅の20%＝カード幅の6割を左右に流す。 */
		transform: translateX(calc(var(--card-sheen) * -40%));
	}
	.holo-soft {
		--holo-rest: 0.12;
		--holo-active: 0.3;
	}
	.holo-strong {
		--holo-rest: 0.2;
		--holo-active: 0.45;
	}
	.holo-prism {
		--holo-rest: 0.25;
		--holo-active: 0.5;
	}
	.tilt.active .holo,
	.tilt.sway .holo {
		opacity: var(--holo-active);
	}
	.sparkle {
		mix-blend-mode: screen;
		background-image:
			radial-gradient(circle at 20% 30%, #fff 0 1.2px, transparent 2.6px),
			radial-gradient(circle at 72% 18%, #fff 0 1px, transparent 2.2px),
			radial-gradient(circle at 82% 64%, #fff 0 1.4px, transparent 3px),
			radial-gradient(circle at 34% 78%, #fff 0 1px, transparent 2.2px),
			radial-gradient(circle at 56% 46%, #fff 0 1.1px, transparent 2.4px);
		animation: card-twinkle 1.6s ease-in-out infinite alternate;
	}
	@keyframes card-twinkle {
		from {
			opacity: 0.2;
		}
		to {
			opacity: 1;
		}
	}
	/* 指の位置に光が映る。触っていないときは消す。 */
	.glare {
		mix-blend-mode: soft-light;
		opacity: 0;
		transition: opacity 0.3s;
	}
	.glare-spot {
		inset: -50%;
		background: radial-gradient(circle at center, var(--card-glare-color), transparent 25%);
		/* 板は2倍の大きさなので、25%動かすとカードの端に届く。 */
		transform: translate(calc(var(--gx, 0) * 25%), calc(var(--gy, 0) * 25%));
	}
	.tilt.active .glare,
	.tilt.sway .glare {
		opacity: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.tilt {
			transform: none;
			transition: none;
		}
		.tilt.sway,
		.sparkle {
			animation: none;
		}
	}
</style>
