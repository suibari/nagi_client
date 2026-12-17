<script lang="ts">
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import LookStage from './LookStage.svelte';
	import { LOOKS, LOOK_LABEL, TIERS, TIER_LABEL, lookCard, type Look, type Tier } from './look';

	/*
	 * 詳細モーダルの見栄え案を、同じカード・同じ条件で見比べる開発用ページ（/dev/card-look）。
	 * 本番では +page.ts が 404 を投げる。モーダルは CardDetailDialog の「所持カードを見返す」
	 * 表示を写したもので、カードの部分だけを案ごとに差し替える。触って試すなら /dev/cards の
	 * 「詳細モーダルの見栄え案」のほうが操作しやすい。
	 *
	 * ?look=current|a|b|c  ?tier=none|silver|gold|red|prism  ?side=back（B案の裏）
	 * ?levelup（開いたときに1段下の色から回して上げる） ?shot（切り替えの帯を隠す）
	 */
	const card = lookCard();
	const params = $derived(page.url.searchParams);
	const look = $derived<Look>(
		LOOKS.includes(params.get('look') as Look) ? (params.get('look') as Look) : 'a',
	);
	const tierParam = $derived(params.get('tier') ?? 'gold');
	const tier = $derived<Tier | undefined>(
		TIERS.includes(tierParam as Tier) ? (tierParam as Tier) : undefined,
	);
	const shot = $derived(params.has('shot'));

	let back = $state(false);
	$effect(() => {
		back = params.get('side') === 'back';
	});
	let stage = $state<LookStage>();
	$effect(() => {
		if (!params.has('levelup') || !stage) return;
		const timer = setTimeout(() => stage?.levelUp(), 600);
		return () => clearTimeout(timer);
	});

	function href(next: Record<string, string | undefined>) {
		const query = new URLSearchParams({
			look,
			tier: tier ?? 'none',
			...(back ? { side: 'back' } : {}),
		});
		for (const [key, value] of Object.entries(next)) {
			if (value === undefined) query.delete(key);
			else query.set(key, value);
		}
		return `?${query}`;
	}
</script>

{#if !shot}
	<nav class="switcher" aria-label="見栄え案の切り替え">
		{#each LOOKS as option (option)}
			<a href={href({ look: option, side: undefined })} class:on={option === look}
				>{LOOK_LABEL[option]}</a
			>
		{/each}
		<span class="sep"></span>
		{#each ['none', ...TIERS] as option (option)}
			<a href={href({ tier: option })} class:on={option === (tier ?? 'none')}
				>{option === 'none' ? '色なし' : TIER_LABEL[option as Tier]}</a
			>
		{/each}
		<span class="sep"></span>
		<button type="button" onclick={() => stage?.levelUp()} disabled={!tier || look === 'current'}
			>進化を再生</button
		>
		<a href="/dev/cards#card-look">/dev/cards で触る</a>
	</nav>
{/if}

<div class="draw-backdrop" role="presentation">
	<div class="draw-dialog" role="dialog" aria-modal="true" aria-labelledby="look-title">
		<h2 id="look-title" class="draw-title">{card.nameJa}</h2>
		<LookStage bind:this={stage} {card} {look} {tier} bind:back />
		{#if look === 'b'}
			<button type="button" class="flip-button" onclick={() => (back = !back)}>
				{back ? '表に戻す' : '裏の記録を見る'}
			</button>
		{/if}
		<div class="draw-comment">
			<p class="draw-bubble">{card.commentJa}</p>
		</div>
		<p class="draw-next">2026年10月3日 8:12 に入手</p>
		<div class="draw-actions">
			<Button variant="secondary" type="button">閉じる</Button>
		</div>
	</div>
</div>

<style>
	.switcher {
		position: fixed;
		z-index: 200;
		inset-block-start: 8px;
		inset-inline: 8px;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		padding: 6px;
		border-radius: 10px;
		background: rgb(16 18 25 / 0.85);
		font-size: 0.75rem;
	}
	.switcher a,
	.switcher button {
		padding: 2px 8px;
		border: 1px solid rgb(255 255 255 / 0.3);
		border-radius: 999px;
		background: none;
		color: white;
		font: inherit;
		text-decoration: none;
		cursor: pointer;
	}
	.switcher .on {
		background: white;
		color: #111;
	}
	.switcher .sep {
		inline-size: 8px;
	}

	/* ---- CardDetailDialog の見返し表示を写したもの ---- */
	.draw-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		display: grid;
		place-items: center;
		padding: 20px;
		background: rgb(0 0 0 / 0.62);
	}
	.draw-dialog {
		display: grid;
		justify-items: center;
		gap: 0.9rem;
		inline-size: min(100%, 380px);
		max-block-size: 90dvh;
		overflow-y: auto;
		scrollbar-width: none;
		padding: 1.4rem 1.2rem 1.2rem;
		border-radius: var(--radius-l);
		background: var(--bg-raised);
		box-shadow: var(--shadow-pop);
	}
	.draw-title {
		margin: 0;
		font-size: 1.05rem;
	}
	.flip-button {
		margin-block-start: -0.3rem;
		padding: 0.25rem 0.8rem;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--bg-inset);
		color: var(--text);
		font-size: 0.8rem;
		font-weight: 700;
	}
	.draw-comment {
		display: grid;
		place-items: center;
		inline-size: 100%;
	}
	.draw-bubble {
		position: relative;
		margin: 0;
		padding: 0.6rem 0.85rem;
		border: 1px solid var(--bubble-bot-border);
		border-radius: var(--radius-m);
		background: var(--bubble-bot-bg);
		font-size: 0.9rem;
		line-height: 1.5;
	}
	.draw-bubble::before {
		content: '';
		position: absolute;
		inset-block-start: -7px;
		inset-inline-start: 1.2rem;
		inline-size: 12px;
		block-size: 12px;
		border-inline-start: 1px solid var(--bubble-bot-border);
		border-block-start: 1px solid var(--bubble-bot-border);
		background: var(--bubble-bot-bg);
		transform: rotate(45deg);
	}
	.draw-next {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.8rem;
	}
</style>
