<script lang="ts">
	import type { CardRarity, CardView } from '$lib/api/types';
	import { drawnTier, drawnTierLevelUp, type DrawnTier } from '$lib/cards/drawn-tier';
	import { m } from '$lib/i18n/i18n.svelte';
	import AffirmationCard from '$lib/components/AffirmationCard.svelte';
	import CardBack from '$lib/components/CardBack.svelte';
	import CardPack from '$lib/components/CardPack.svelte';
	import CardTilt from '$lib/components/CardTilt.svelte';

	/*
	 * パックを開けて即おすそわけ（#425）になり、累計の色が上がる（#426）までの通しの見本。
	 * 尺と順番をオーナーが見て決めるための再生台。本番の CardDetailDialog はこの尺と順番に合わせてある。
	 * 開封とせり上がりは本番の CardPack と同じ部品・同じ尺（0.9秒）を使い、
	 * 回転は #426 と同じ「2回転してから色を替え、光が横切る」にしている。
	 * 案内の文言とƵは #425 の CardAutoDonateNotice と AppView のボードの値に合わせた仮置き。
	 */

	const RARITIES: CardRarity[] = ['N', 'R', 'SR', 'UR', 'AAR'];
	// 引いた1枚をおすそわけ屋さんに置いたときにもらえる Ƶ（#425 のボードの値）。
	const ZENNY: Record<CardRarity, number> = { N: 1, R: 3, SR: 10, UR: 30, AAR: 100 };
	const TOTALS = [4, 5, 8, 16, 32];
	const TIER_LABEL: Record<DrawnTier, string> = {
		silver: '銀',
		gold: '金',
		red: '赤',
		prism: 'プリズム',
	};

	// 尺（ミリ秒）。せり上がりと裏→表は本番の CardDetailDialog と同じ、回転は #426 と同じ。
	const EMERGE_MS = 900;
	const FLIP_MS = 650;
	const DON_MS = 650;
	const DON_HOLD_MS = 550;
	const NOTICE_HOLD_MS = 1700;
	const SPIN_MS = 1100;
	const SWEEP_MS = 900;

	type Phase = 'sealed' | 'emerging' | 'flip' | 'don' | 'donate' | 'spin' | 'raised' | 'done';
	const STEPS: { phase: Phase[]; label: string }[] = [
		{ phase: ['sealed', 'emerging', 'flip', 'don'], label: '1. パックから登場（どん）' },
		{ phase: ['donate'], label: '2. おすそわけ屋さんにあずけた（+Ƶ）' },
		{ phase: ['spin', 'raised'], label: '3. くるくる回って進化' },
	];

	let rarity = $state<CardRarity>('N');
	let total = $state(4);
	let autoOpen = $state(true);
	let run = $state(0);
	let phase = $state<Phase>('sealed');
	let packButton = $state<HTMLButtonElement>();
	let timers: ReturnType<typeof setTimeout>[] = [];

	const levelUp = $derived(drawnTierLevelUp(rarity, total));
	const card = $derived<CardView>({
		id: 2,
		volume: 1,
		rarity,
		attribute: 'water',
		atk: 1200,
		def: 1800,
		nameJa: 'ひとやすみの魔法',
		nameEn: 'A moment of rest',
		raceJa: 'もふもふ族',
		raceEn: 'Fluffy',
		textJa: '今日は深呼吸だけでも大丈夫。休む時間も、きみを明日へ連れていく。',
		textEn: 'Even a single deep breath is enough today. Rest, too, carries you to tomorrow.',
		owned: true,
		instanceId: 'mock-draw-sequence',
		acquiredAt: '2026-10-03T08:12:00+09:00',
		drawnTotal: total,
	});
	// 回り終えるまでは前の色。上がらないときは今の色のまま。
	const raisedOrDone = $derived(phase === 'raised' || phase === 'done');
	const shownTier = $derived(levelUp && !raisedOrDone ? levelUp.from : drawnTier(rarity, total));
	const revealed = $derived(!['sealed', 'emerging'].includes(phase));
	const noticeShown = $derived(['donate', 'spin', 'raised', 'done'].includes(phase));

	function clearTimers() {
		for (const t of timers) clearTimeout(t);
		timers = [];
	}
	function at(ms: number, next: () => void) {
		timers.push(setTimeout(next, ms));
	}

	function play() {
		clearTimers();
		phase = 'sealed';
		run += 1;
		if (autoOpen) at(1100, () => packButton?.click());
	}

	// パックの封を破り切ったところから、最後まで決まった尺で流す。
	function opened() {
		if (phase !== 'sealed') return;
		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		phase = 'emerging';
		let t = EMERGE_MS;
		at(t, () => (phase = 'flip'));
		t += FLIP_MS;
		at(t, () => (phase = 'don'));
		t += DON_MS + DON_HOLD_MS;
		at(t, () => (phase = 'donate'));
		t += NOTICE_HOLD_MS;
		if (!levelUp) {
			at(t, () => (phase = 'done'));
			return;
		}
		if (reduce) {
			at(t, () => (phase = 'raised'));
		} else {
			at(t, () => (phase = 'spin'));
			t += SPIN_MS;
			at(t, () => (phase = 'raised'));
		}
		at(t + SWEEP_MS, () => (phase = 'done'));
	}

	$effect(() => clearTimers);
</script>

<div class="seq">
	<div class="controls">
		<div class="row" role="group" aria-label="通しのレア度">
			<span class="label">レア度</span>
			{#each RARITIES as option (option)}
				<button type="button" aria-pressed={rarity === option} onclick={() => (rarity = option)}
					>{option}</button
				>
			{/each}
		</div>
		<div class="row" role="group" aria-label="累計">
			<span class="label">累計</span>
			{#each TOTALS as option (option)}
				<button type="button" aria-pressed={total === option} onclick={() => (total = option)}
					>{option}枚目</button
				>
			{/each}
		</div>
		<div class="row" role="group" aria-label="開封">
			<span class="label">開封</span>
			<button type="button" aria-pressed={autoOpen} onclick={() => (autoOpen = true)}
				>自動で破る</button
			>
			<button type="button" aria-pressed={!autoOpen} onclick={() => (autoOpen = false)}
				>自分でなぞる</button
			>
		</div>
		<div class="row">
			<span class="label">再生</span>
			<button type="button" class="play" onclick={play}>▶ 最初から再生</button>
		</div>
		<p class="note">
			{#if levelUp}
				この1枚で累計 {total} 枚。{levelUp.from ? TIER_LABEL[levelUp.from] : '色なし'} →
				{TIER_LABEL[levelUp.to]} に上がる（即おすそわけ＋進化）。
			{:else}
				この1枚で累計 {total} 枚。段階は
				{shownTier ? TIER_LABEL[shownTier] : '色なし'} のまま（即おすそわけだけ）。
			{/if}
			手元が3枚のときに引いた4枚目は、その場でおすそわけ屋さんに並ぶ（#425）。
		</p>
		<ol class="steps">
			{#each STEPS as step (step.label)}
				<li
					class:now={step.phase.includes(phase)}
					class:skip={step.phase.includes('spin') && !levelUp}
				>
					{step.label}{#if step.phase.includes('spin') && !levelUp}（今回は無し）{/if}
				</li>
			{/each}
		</ol>
	</div>

	<div class="panel">
		{#key run}
			{#if levelUp && raisedOrDone}
				<!-- 段階が上がったら、見出しの場所で知らせる（カードに重ねない）。 -->
				<p class="title level-up" data-tier={levelUp.to} role="status">
					<span>レベルアップ！</span><b>{TIER_LABEL[levelUp.to]}</b>
				</p>
			{:else}
				<p class="title">
					{phase === 'sealed' || phase === 'emerging' ? m.cardPackTitle() : m.cardDrawAgainTitle()}
				</p>
			{/if}
			<div class="seq-shell" data-phase={phase}>
				<div
					class="stage"
					class:in-pack={phase === 'sealed'}
					class:emerging={phase === 'emerging'}
					class:revealed
					class:don={phase === 'don'}
				>
					<div class="spin" class:spinning={phase === 'spin'} style:--spin-ms="{SPIN_MS}ms">
						<div class="flip">
							<div class="face rear"><CardBack /></div>
							<div class="face front">
								<CardTilt size="full" rarity={card.rarity} interactive={phase === 'done'}>
									<AffirmationCard {card} size="full" detail drawnTier={shownTier} />
								</CardTilt>
							</div>
						</div>
					</div>
				</div>
				{#if phase === 'emerging'}
					<div class="beam" aria-hidden="true"></div>
				{/if}
				{#if phase === 'don'}
					<div class="shock" aria-hidden="true"></div>
				{/if}
				{#if phase === 'raised'}
					<div class="sweep" aria-hidden="true" style:--sweep-ms="{SWEEP_MS}ms"></div>
				{/if}
				{#if phase === 'sealed' || phase === 'emerging'}
					<CardPack bind:ref={packButton} opened={phase === 'emerging'} onopen={opened} />
				{/if}
			</div>
			{#if phase === 'sealed'}
				<p class="hint">{m.cardPackHint()}</p>
			{/if}
			{#if noticeShown}
				<section class="donated" aria-live="polite">
					<img src="/bot_assist_petted.png" alt="" width="264" height="350" />
					<div>
						<p class="donated-title">
							4枚目だから、おすそわけ屋さんにあずけたよ
							<strong class="zenny">+{ZENNY[rarity]}<small>Ƶ</small></strong>
						</p>
						<span class="donated-link">おすそわけ屋さんを見る →</span>
					</div>
				</section>
			{/if}
		{/key}
	</div>
</div>

<style>
	.seq {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 360px);
		gap: 1rem;
		align-items: start;
	}
	@media (max-width: 760px) {
		.seq {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.controls {
		display: grid;
		gap: 0.5rem;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
	}
	.label {
		min-inline-size: 3.5em;
		color: var(--text-muted);
		font-size: 0.8rem;
		font-weight: 700;
	}
	.row button {
		padding: 0.2rem 0.7rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--bg-raised);
		color: var(--text);
		font: inherit;
		font-size: 0.85rem;
		cursor: pointer;
	}
	.row button[aria-pressed='true'],
	.row button.play {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--text-on-accent);
	}
	.note {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	.steps {
		margin: 0;
		padding-inline-start: 1.2rem;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.steps li.now {
		color: var(--accent-strong);
		font-weight: 800;
	}
	.steps li.skip {
		opacity: 0.6;
	}

	/* 詳細モーダルと同じく、暗い幕の上の明るい板に置く。 */
	.panel {
		display: grid;
		justify-items: center;
		gap: 0.7rem;
		min-block-size: 640px;
		margin: 14px;
		padding: 1.2rem 1.2rem 1.4rem;
		border-radius: var(--radius-l);
		background: var(--bg-raised);
		box-shadow: var(--shadow-pop);
		outline: 14px solid rgb(0 0 0 / 0.62);
		align-content: start;
	}
	.title {
		margin: 0;
		color: var(--text-strong);
		font-weight: 800;
	}
	.hint {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.seq-shell {
		position: relative;
		inline-size: min(100%, 300px);
	}
	.stage {
		position: relative;
		z-index: 1;
		perspective: 1200px;
	}
	.stage.in-pack {
		visibility: hidden;
	}
	/* せり上がりは本番（CardDetailDialog の draw-emerge）と同じ動き。 */
	.stage.emerging {
		animation: emerge 0.9s cubic-bezier(0.2, 0.8, 0.3, 1) both;
	}
	@keyframes emerge {
		0% {
			transform: translateY(24%) scale(0.92);
			filter: brightness(1.6);
		}
		55% {
			transform: translateY(-7%) scale(1.03);
			filter: brightness(1.15) drop-shadow(0 0 22px rgb(255 252 230 / 0.9));
		}
		100% {
			transform: none;
			filter: none;
		}
	}
	.beam {
		position: absolute;
		z-index: 0;
		inset-block: -30% 10%;
		inset-inline: 18%;
		border-radius: 50%;
		background: radial-gradient(
			ellipse 50% 60% at 50% 55%,
			rgb(255 255 255 / 0.95),
			rgb(255 246 200 / 0.55) 35%,
			rgb(170 235 255 / 0.25) 60%,
			transparent 78%
		);
		filter: blur(6px);
		pointer-events: none;
		animation: beam 0.9s ease-out forwards;
	}
	@keyframes beam {
		0% {
			opacity: 0;
			transform: scaleY(0.4);
		}
		30% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: scaleY(1.2);
		}
	}
	.spin,
	.flip {
		display: grid;
		inline-size: 100%;
		transform-style: preserve-3d;
	}
	.flip {
		transition: transform 0.65s cubic-bezier(0.2, 0.8, 0.25, 1);
	}
	.stage.revealed .flip {
		transform: rotateY(180deg);
	}
	.face {
		grid-area: 1 / 1;
		display: grid;
		place-items: center;
		backface-visibility: hidden;
	}
	.face.rear {
		aspect-ratio: 59 / 86;
		border-radius: var(--radius-s);
	}
	.face.front {
		transform: rotateY(180deg);
	}
	/* どん：表になった瞬間に一度大きく押し出して、少し沈んで止まる。 */
	.stage.don {
		animation: don 0.65s cubic-bezier(0.2, 0.9, 0.3, 1.2);
	}
	@keyframes don {
		0% {
			transform: scale(1);
		}
		22% {
			transform: scale(1.12) translateY(-2%);
			filter: brightness(1.25) drop-shadow(0 0 26px rgb(255 248 220 / 0.9));
		}
		45% {
			transform: scale(0.97) translateY(1%) rotate(-0.6deg);
		}
		62% {
			transform: scale(1.01) rotate(0.4deg);
		}
		100% {
			transform: none;
			filter: none;
		}
	}
	.shock {
		position: absolute;
		inset: 8% -6%;
		z-index: 0;
		border: 3px solid rgb(255 255 255 / 0.9);
		border-radius: 50%;
		box-shadow: 0 0 24px rgb(255 240 190 / 0.9);
		pointer-events: none;
		animation: shock 0.6s ease-out forwards;
	}
	@keyframes shock {
		0% {
			opacity: 0.95;
			transform: scale(0.6);
		}
		100% {
			opacity: 0;
			transform: scale(1.35);
		}
	}
	/* 進化：2回転（#426 と同じ）。回っている間は裏も見える。 */
	.spin.spinning {
		animation: spin var(--spin-ms) cubic-bezier(0.45, 0, 0.2, 1);
	}
	@keyframes spin {
		from {
			transform: rotateY(0deg) scale(1);
		}
		50% {
			transform: rotateY(360deg) scale(1.04);
		}
		to {
			transform: rotateY(720deg) scale(1);
		}
	}
	.sweep {
		position: absolute;
		inset: 0;
		z-index: 3;
		background: linear-gradient(
			105deg,
			transparent 35%,
			rgb(255 255 255 / 0.85) 50%,
			transparent 65%
		);
		background-size: 260% 100%;
		mix-blend-mode: screen;
		pointer-events: none;
		animation: sweep var(--sweep-ms) ease-out forwards;
	}
	@keyframes sweep {
		from {
			background-position: 130% 0;
			opacity: 1;
		}
		to {
			background-position: -130% 0;
			opacity: 0;
		}
	}
	.level-up {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		animation: level-up 0.7s cubic-bezier(0.2, 0.9, 0.3, 1.3) both;
	}
	.level-up b {
		font-size: 1.3rem;
	}
	.level-up[data-tier='silver'] b {
		color: #5b6672;
	}
	.level-up[data-tier='gold'] b {
		color: #8a5a08;
	}
	.level-up[data-tier='red'] b {
		color: #a3172c;
	}
	.level-up[data-tier='prism'] b {
		color: #4a5f8a;
	}
	@keyframes level-up {
		from {
			opacity: 0;
			transform: translateY(8px) scale(0.6);
		}
	}

	/* 即おすそわけの案内（#425 の CardAutoDonateNotice の見た目に合わせた仮置き）。 */
	.donated {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0.6rem;
		inline-size: min(100%, 320px);
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--accent-border);
		border-radius: var(--radius-m);
		background: var(--accent-softer);
		animation: donated-in 420ms ease-out both;
	}
	.donated img {
		inline-size: 52px;
		block-size: auto;
	}
	.donated p {
		margin: 0;
	}
	.donated-title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 0.5rem;
		color: var(--text-strong);
		font-weight: 800;
		font-size: 0.92rem;
	}
	.zenny {
		color: var(--accent-strong);
		font-size: 1.15rem;
		font-variant-numeric: tabular-nums;
		animation: zenny-pop 700ms 240ms ease-out both;
	}
	.zenny small {
		margin-inline-start: 0.15em;
		font-size: 0.75em;
	}
	.donated-link {
		color: var(--accent-strong);
		font-weight: 700;
		font-size: 0.85rem;
	}
	@keyframes donated-in {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	@keyframes zenny-pop {
		0% {
			opacity: 0;
			transform: scale(0.5);
		}
		60% {
			opacity: 1;
			transform: scale(1.25);
		}
		100% {
			transform: scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.stage.emerging,
		.stage.don,
		.spin.spinning,
		.beam,
		.shock,
		.sweep,
		.level-up,
		.donated,
		.zenny {
			animation: none;
		}
	}
</style>
