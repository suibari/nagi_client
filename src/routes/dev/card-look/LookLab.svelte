<script lang="ts">
	import type { CardRarity } from '$lib/api/types';
	import LookStage from './LookStage.svelte';
	import { LOOKS, LOOK_LABEL, TIERS, TIER_LABEL, lookCard, type Look, type Tier } from './look';

	/*
	 * 詳細モーダルの見栄え案（試作）を、その場で触って見比べるための操作盤つきの1枚。
	 * /dev/cards に置く。モーダルの見た目で見たいときは /dev/card-look を開く。
	 */
	let { initialLook = 'a', initialTier = 'silver' }: { initialLook?: Look; initialTier?: Tier } =
		$props();

	const RARITIES: CardRarity[] = ['N', 'R', 'SR', 'UR', 'AAR'];
	// svelte-ignore state_referenced_locally
	let look = $state<Look>(initialLook);
	// svelte-ignore state_referenced_locally
	let tier = $state<Tier | undefined>(initialTier);
	let rarity = $state<CardRarity>('SR');
	let back = $state(false);
	let stage = $state<LookStage>();
	const card = $derived(lookCard(rarity));
	const modalHref = $derived(
		`/dev/card-look?look=${look}&tier=${tier ?? 'none'}${back && look === 'b' ? '&side=back' : ''}`,
	);
</script>

<div class="lab">
	<div class="controls">
		<div class="row" role="group" aria-label="案">
			<span class="label">案</span>
			{#each LOOKS as option (option)}
				<button
					type="button"
					aria-pressed={look === option}
					onclick={() => {
						look = option;
						back = false;
					}}>{LOOK_LABEL[option]}</button
				>
			{/each}
		</div>
		<div class="row" role="group" aria-label="累計の色">
			<span class="label">色</span>
			<button type="button" aria-pressed={!tier} onclick={() => (tier = undefined)}>色なし</button>
			{#each TIERS as option (option)}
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
		<div class="row">
			<span class="label">演出</span>
			<button type="button" disabled={!tier || look === 'current'} onclick={() => stage?.levelUp()}>
				進化を再生（{tier ? TIER_LABEL[tier] : '色を選んでください'}へ）
			</button>
			<button type="button" disabled={look !== 'b'} onclick={() => (back = !back)}>
				{back ? '表に戻す' : '裏の記録を見る（B案）'}
			</button>
			<a href={modalHref}>モーダルの見た目で開く →</a>
		</div>
		<p class="note">
			現行以外は試作で、累計の色・記録の値は見本です（色を選ぶと、その色にちょうど届いた枚数になります）。
			進化は1段下の色から回って替わります。銀を選ぶと「色なし→銀」です。
		</p>
	</div>
	<div class="panel">
		<LookStage bind:this={stage} {card} {look} {tier} bind:back />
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
	.row a {
		font-size: 0.85rem;
	}
	.note {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
	/* 詳細モーダルと同じ地（暗い幕の上の明るい板）に置いて、白い面の見え方を揃える。 */
	.panel {
		display: grid;
		place-items: center;
		padding: 1.4rem 1.2rem;
		border-radius: var(--radius-l);
		background: var(--bg-raised);
		box-shadow: var(--shadow-pop);
		outline: 14px solid rgb(0 0 0 / 0.62);
		margin: 14px;
	}
</style>
