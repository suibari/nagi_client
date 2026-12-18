<script lang="ts">
	import type { CardAttribute, CardRarity, CardView } from '$lib/api/types';
	import { DRAWN_TIERS, DRAWN_TIER_THRESHOLDS, type DrawnTier } from '$lib/cards/drawn-tier';
	import AffirmationCard from '$lib/components/AffirmationCard.svelte';
	import CardBack from '$lib/components/CardBack.svelte';
	import CardTilt from '$lib/components/CardTilt.svelte';

	/*
	 * 詳細モーダルのカード面（CARD-16）・カードの背（CARD-18）・パック開封（CARD-09）を、
	 * その場で切り替えて触るための操作盤。/dev/cards に置く。
	 */
	let { onopen }: { onopen: (card: CardView, fromPack: boolean) => void } = $props();

	const RARITIES: CardRarity[] = ['N', 'R', 'SR', 'UR', 'AAR'];
	const TIER_LABEL: Record<DrawnTier, string> = {
		silver: '銀',
		gold: '金',
		red: '赤',
		prism: 'プリズム',
	};

	const ATTRIBUTES: { value: CardAttribute; label: string }[] = [
		{ value: 'light', label: '光' },
		{ value: 'dark', label: '闇' },
		{ value: 'fire', label: '炎' },
		{ value: 'water', label: '水' },
		{ value: 'wind', label: '風' },
		{ value: 'earth', label: '地' },
	];

	let rarity = $state<CardRarity>('SR');
	let attribute = $state<CardAttribute>('water');
	let withArt = $state(false);
	let tier = $state<DrawnTier | undefined>('prism');
	let back = $state(false);

	function totalFor(r: CardRarity, t: DrawnTier | undefined): number {
		return t ? DRAWN_TIER_THRESHOLDS[r][DRAWN_TIERS.indexOf(t)] : 1;
	}
	const card = $derived<CardView>({
		id: 2,
		volume: 1,
		rarity,
		attribute,
		art: withArt ? 'anniv-hbd' : undefined,
		atk: 1200,
		def: 1800,
		nameJa: 'ひとやすみの魔法',
		nameEn: 'A moment of rest',
		raceJa: 'もふもふ族',
		raceEn: 'Fluffy',
		textJa: '今日は深呼吸だけでも大丈夫。休む時間も、きみを明日へ連れていく。',
		textEn: 'Even a single deep breath is enough today. Rest, too, carries you to tomorrow.',
		owned: true,
		instanceId: 'mock-face-lab',
		commentJa: '深呼吸、いっしょにしよっか。ひと息ついたきみも、ちゃんとえらいよ。',
		acquiredAt: '2026-10-03T08:12:00+09:00',
		drawnTotal: totalFor(rarity, tier),
	});

	/*
	 * 進化の回転の見本（本実装は #426）。2回転するあいだに1段下の色から替える。
	 * 回転中はカードの背が見える。
	 */
	const SPIN_MS = 1100;
	let spinning = $state(false);
	let override = $state<{ tier: DrawnTier | undefined } | undefined>();
	const shownTier = $derived(override ? override.tier : tier);
	function levelUp() {
		if (!tier || spinning) return;
		const index = DRAWN_TIERS.indexOf(tier);
		back = false;
		override = { tier: index > 0 ? DRAWN_TIERS[index - 1] : undefined };
		spinning = true;
		setTimeout(() => (override = undefined), SPIN_MS * 0.4);
		setTimeout(() => (spinning = false), SPIN_MS);
	}
</script>

<div class="lab">
	<div class="controls">
		<div class="row" role="group" aria-label="面">
			<span class="label">面</span>
			<button type="button" aria-pressed={!back} onclick={() => (back = false)}>表</button>
			<button type="button" aria-pressed={back} onclick={() => (back = true)}>裏</button>
		</div>
		<div class="row" role="group" aria-label="累計の色">
			<span class="label">色</span>
			<button type="button" aria-pressed={!tier} onclick={() => (tier = undefined)}>色なし</button>
			{#each DRAWN_TIERS as option (option)}
				<button type="button" aria-pressed={tier === option} onclick={() => (tier = option)}
					>{TIER_LABEL[option]}</button
				>
			{/each}
		</div>
		<div class="row" role="group" aria-label="レア度">
			<span class="label">レア度</span>
			{#each RARITIES as option (option)}
				<button type="button" aria-pressed={rarity === option} onclick={() => (rarity = option)}
					>{option}</button
				>
			{/each}
		</div>
		<div class="row" role="group" aria-label="属性">
			<span class="label">属性</span>
			{#each ATTRIBUTES as option (option.value)}
				<button
					type="button"
					aria-pressed={attribute === option.value}
					onclick={() => (attribute = option.value)}>{option.label}</button
				>
			{/each}
		</div>
		<div class="row" role="group" aria-label="絵柄">
			<span class="label">絵柄</span>
			<button type="button" aria-pressed={!withArt} onclick={() => (withArt = false)}>なし</button>
			<button type="button" aria-pressed={withArt} onclick={() => (withArt = true)}>あり</button>
		</div>
		<div class="row">
			<span class="label">演出</span>
			<button type="button" onclick={() => onopen(card, true)}>パック開封から見る</button>
			<button type="button" onclick={() => onopen(card, false)}>詳細モーダルで開く</button>
			<button type="button" disabled={!tier} onclick={levelUp}>
				進化を再生（{tier ? TIER_LABEL[tier] : '色を選んでください'}へ）
			</button>
		</div>
		<p class="note">
			カードをなぞると傾く。累計は選んだ色にちょうど届いた枚数（{card.drawnTotal}枚）にしている。
			パック開封は、切り取り線を横になぞるか、タップで開く。進化の回転は #426
			の本実装に先立つ見本で、本番の詳細モーダルにはまだ無い。
		</p>
	</div>
	<div class="panel">
		<div class="stage">
			<div class="spin" class:spinning style:--spin-ms="{SPIN_MS}ms">
				<div class="flip" class:back>
					<div class="face" aria-hidden={back}>
						<CardTilt size="full" rarity={card.rarity} interactive={!back && !spinning}>
							<AffirmationCard {card} size="full" detail drawnTier={shownTier} />
						</CardTilt>
					</div>
					<div class="face rear" aria-hidden={!back}>
						<CardTilt size="full" interactive={back && !spinning}>
							<div class="back-card"><CardBack /></div>
						</CardTilt>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.lab {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 360px);
		gap: 1rem;
		align-items: start;
	}
	@media (max-width: 760px) {
		.lab {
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
	.row button[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--text-on-accent);
	}
	.row button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.note {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	/* 詳細モーダルと同じく、暗い幕の上の明るい板に置いて白い面の見え方を揃える。 */
	.panel {
		display: grid;
		place-items: center;
		margin: 14px;
		padding: 1.4rem 1.2rem;
		border-radius: var(--radius-l);
		background: var(--bg-raised);
		box-shadow: var(--shadow-pop);
		outline: 14px solid rgb(0 0 0 / 0.62);
	}
	.stage {
		display: grid;
		place-items: center;
		inline-size: min(100%, 300px);
		perspective: 1200px;
	}
	.spin,
	.flip {
		display: grid;
		inline-size: 100%;
		transform-style: preserve-3d;
	}
	.spin.spinning {
		animation: spin var(--spin-ms) cubic-bezier(0.3, 0.6, 0.25, 1);
	}
	@keyframes spin {
		to {
			transform: rotateY(720deg);
		}
	}
	.flip {
		transition: transform 0.6s cubic-bezier(0.2, 0.8, 0.25, 1);
	}
	.flip.back {
		transform: rotateY(180deg);
	}
	.face {
		grid-area: 1 / 1;
		display: grid;
		place-items: center;
		backface-visibility: hidden;
	}
	.face.rear {
		transform: rotateY(180deg);
	}
	.back-card {
		position: relative;
		inline-size: 100%;
		aspect-ratio: 59 / 86;
		border-radius: var(--radius-s);
	}
	@media (prefers-reduced-motion: reduce) {
		.spin.spinning {
			animation: none;
		}
		.flip {
			transition: none;
		}
	}
</style>
