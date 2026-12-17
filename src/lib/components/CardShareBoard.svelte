<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { tick } from 'svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import {
		ApiRequestError,
		donateCards,
		getCardBoard,
		putCardWant,
		takeBoardCard,
	} from '$lib/api/appview';
	import type { CardBoardEntry, CardBoardView, CardView, DonatedCard } from '$lib/api/types';
	import {
		boardSummary,
		donateFlightPlan,
		donateVibration,
		matchesBoardFilter,
		type BoardFilter,
	} from '$lib/cards/share-board';
	import { cardCollections } from '$lib/cards/collection.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import AffirmationCard from './AffirmationCard.svelte';
	import CardDetailDialog from './CardDetailDialog.svelte';
	import CardShareHelp from './CardShareHelp.svelte';

	/**
	 * おすそわけボード（CARD-07・CARD-13）。botたんのお店として見せる。
	 * だぶったカードを置いて Ƶ をもらい、まだ持っていないカードを Ƶ で受け取る。
	 *
	 * 置いたときの気持ちよさは「1枚ずつ数えられる」ことから来るので、まとめて置いても
	 * カードを1枚ずつ Ƶ 欄へ吸い込ませ、着いた瞬間に数字を上げる。
	 */
	let { did }: { did: string } = $props();

	let board = $state<CardBoardView | undefined>();
	let loadError = $state('');
	let actionError = $state('');
	let busy = $state(false);
	let showHelp = $state(false);
	let welcome = $state<number | undefined>();
	// 演出中は表示用の残高を実際の残高から遅らせて、着いたカードのぶんだけ足していく。
	let shownBalance = $state(0);
	let bump = $state(0);
	let flying = $state(false);
	let earnedTotal = $state<number | undefined>();
	// 受け取ったカードはカード詳細ダイアログで開く（botたんのコメントもそこで待つ）。
	let received = $state<CardView | undefined>();

	let balanceEl = $state<HTMLElement>();
	let layer = $state<HTMLElement>();
	let timers: ReturnType<typeof setTimeout>[] = [];
	let finishFlight: (() => void) | undefined;

	let filter = $state<BoardFilter>('all');
	// 置いた・受け取った直後だけ、店番の botたんがお礼を言う。
	let thanks = $state<'donate' | 'take' | undefined>();
	let thanksTimer: ReturnType<typeof setTimeout> | undefined;
	// 付け外しの最中のカード。二度押しで逆向きの要求が重ならないようにする。
	let wantBusy = $state<string | undefined>();

	const summary = $derived(boardSummary(board?.cards ?? []));
	const shown = $derived(board?.cards.filter((e) => matchesBoardFilter(e, filter)) ?? []);
	const filters: { id: BoardFilter; label: () => string }[] = [
		{ id: 'all', label: () => m.boardFilterAll() },
		{ id: 'take', label: () => m.boardFilterTake() },
		{ id: 'donate', label: () => m.boardFilterDonate() },
		{ id: 'want', label: () => m.boardFilterWant() },
	];
	const keyOf = (entry: CardBoardEntry) => `${entry.card.volume}-${entry.card.id}`;

	async function load() {
		loadError = '';
		try {
			const view = await getCardBoard();
			board = view;
			if (!flying) shownBalance = view.balance;
			if (view.welcomeGranted) welcome = view.welcomeGranted;
		} catch (e) {
			loadError = e instanceof Error && e.message ? e.message : m.boardLoadFailed();
		}
	}

	$effect(() => {
		void did;
		void load();
		return () => {
			cancelFlight();
			clearTimeout(thanksTimer);
		};
	});

	function sayThanks(kind: 'donate' | 'take') {
		thanks = kind;
		clearTimeout(thanksTimer);
		thanksTimer = setTimeout(() => (thanks = undefined), 4_000);
	}

	function errorText(e: unknown): string {
		if (e instanceof ApiRequestError) {
			if (e.code === 'out_of_stock') return m.boardErrorOutOfStock();
			if (e.code === 'insufficient_zenny') return m.boardErrorInsufficient();
			if (e.code === 'already_owned') return m.boardErrorAlreadyOwned();
			if (e.code === 'not_donatable') return m.boardErrorNotDonatable();
		}
		return m.boardActionFailed();
	}

	const reduceMotion = () =>
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const touchDevice = () =>
		navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;

	function vibrate(pattern: number[]) {
		if (touchDevice() && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
	}

	function cancelFlight() {
		for (const t of timers) clearTimeout(t);
		timers = [];
		if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
			navigator.vibrate(0);
		}
		layer?.replaceChildren();
	}

	/** カードを1枚ずつ Ƶ 欄へ飛ばす。返り値の Promise は最後の1枚が着いたら解決する。 */
	function fly(donated: DonatedCard[], finalBalance: number): Promise<void> {
		const plan = donateFlightPlan(donated);
		const target = balanceEl?.getBoundingClientRect();
		if (!plan.length || !target || !layer || reduceMotion()) {
			shownBalance = finalBalance;
			return Promise.resolve();
		}
		flying = true;
		return new Promise((resolve) => {
			finishFlight = () => {
				cancelFlight();
				shownBalance = finalBalance;
				flying = false;
				finishFlight = undefined;
				resolve();
			};
			for (const step of plan) {
				timers.push(
					setTimeout(() => {
						const source = document
							.querySelector(`[data-board-card="${step.volume}-${step.id}"]`)
							?.getBoundingClientRect();
						const from = source ?? target;
						const chip = document.createElement('span');
						chip.className = `flyer rarity-${step.rarity.toLowerCase()}`;
						chip.style.left = `${from.left + from.width / 2 - 18}px`;
						chip.style.top = `${from.top + from.height / 2 - 26}px`;
						layer!.append(chip);
						const dx = target.left + target.width / 2 - (from.left + from.width / 2);
						const dy = target.top + target.height / 2 - (from.top + from.height / 2);
						// 上へふくらむ弧。中間点を持ち上げて、縮みながら吸い込まれる。
						const lift = Math.min(-60, dy / 2 - 80);
						const animation = chip.animate(
							[
								{ transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 },
								{
									transform: `translate(${dx / 2}px, ${lift}px) scale(0.8) rotate(-12deg)`,
									opacity: 1,
									offset: 0.45,
								},
								{
									transform: `translate(${dx}px, ${dy}px) scale(0.15) rotate(8deg)`,
									opacity: 0.4,
								},
							],
							{ duration: step.durationMs, easing: 'cubic-bezier(.45,.05,.55,.95)' },
						);
						animation.onfinish = () => {
							chip.remove();
							shownBalance += step.zenny;
							bump += 1;
							vibrate(donateVibration(step.rarity));
						};
					}, step.delayMs),
				);
			}
			const last = plan[plan.length - 1];
			timers.push(setTimeout(() => finishFlight?.(), last.delayMs + last.durationMs + 120));
		});
	}

	async function donate(input: Parameters<typeof donateCards>[0]) {
		if (busy || !board) return;
		busy = true;
		actionError = '';
		earnedTotal = undefined;
		try {
			const result = await donateCards(input);
			const before = board.balance;
			shownBalance = before;
			await tick();
			await fly(result.donated, result.balance);
			if (result.earned) {
				earnedTotal = result.earned;
				sayThanks('donate');
			}
			// 所持枚数が減ったので、図鑑のキャッシュも取り直す。
			void cardCollections.refresh(did);
			await load();
		} catch (e) {
			actionError = errorText(e);
		} finally {
			busy = false;
		}
	}

	async function take(entry: CardBoardEntry) {
		if (busy) return;
		busy = true;
		actionError = '';
		try {
			const result = await takeBoardCard({
				card: { volume: entry.card.volume, id: entry.card.id },
				price: entry.price,
			});
			shownBalance = result.balance;
			bump += 1;
			cardCollections.applyCard(did, result.card);
			received = result.card;
			sayThanks('take');
			await load();
		} catch (e) {
			actionError = errorText(e);
			await load();
		} finally {
			busy = false;
		}
	}

	/** ほしい宣言の付け外し。表示は先に切り替え、失敗したら戻す。 */
	async function toggleWant(entry: CardBoardEntry) {
		const key = keyOf(entry);
		if (wantBusy || !board) return;
		const next = !entry.wanted;
		wantBusy = key;
		actionError = '';
		const apply = (wanted: boolean) => {
			if (!board) return;
			board = {
				...board,
				cards: board.cards.map((e) => (keyOf(e) === key ? { ...e, wanted } : e)),
			};
		};
		apply(next);
		try {
			const result = await putCardWant({
				card: { volume: entry.card.volume, id: entry.card.id },
				wanted: next,
			});
			apply(result.wanted);
		} catch (e) {
			apply(!next);
			actionError = errorText(e);
		} finally {
			wantBusy = undefined;
		}
	}

	const cardName = (card: CardView) => (i18n.locale === 'ja' ? card.nameJa : card.nameEn);
	const shopkeeper = $derived(thanks ? '/bot_assist_petted.png' : '/bot_assist_sitting.png');
	const shopLine = $derived(
		thanks === 'donate'
			? m.boardShopThanksDonate()
			: thanks === 'take'
				? m.boardShopThanksTake()
				: m.boardShopGreeting(),
	);
</script>

{#snippet entryTile(entry: CardBoardEntry)}
	<li class="tile" class:muted={!entry.available && !entry.donatable && !entry.card.owned}>
		<div class="tile-card" data-board-card="{entry.card.volume}-{entry.card.id}">
			<!-- 図鑑と同じく、未所持で手に入らないカードは伏せたまま。受け取れるカードだけ表面を見せる。 -->
			<AffirmationCard card={entry.card} revealUnowned={entry.available} />
		</div>
		<div class="tag" class:stock={entry.available && !entry.card.owned}>
			{#if entry.card.owned}
				<span class="badge owned">{m.boardOwned()}</span>
			{:else if entry.available}
				<span class="badge stock">{m.boardInStock()}</span>
				<span class="price">{entry.price}<small>{m.boardUnit()}</small></span>
			{:else}
				<span class="badge none">{m.boardOutOfStock()}</span>
			{/if}
			{#if entry.donatable}
				<span class="spare">{m.boardDonatable({ count: entry.donatable })}</span>
			{/if}
		</div>
		{#if entry.card.owned && entry.wantedByOthers}
			<p class="wanted-note"><span aria-hidden="true">♥</span>{m.boardWantedByOthers()}</p>
		{/if}
		{#if entry.donatable}
			<Button
				variant={entry.wantedByOthers ? 'primary' : 'secondary'}
				size="sm"
				type="button"
				class="donate-one tile-action"
				disabled={busy}
				aria-label="{cardName(entry.card)}: {m.boardDonateOne({ zenny: entry.zenny })}"
				onclick={() =>
					donate({ mode: 'single', card: { volume: entry.card.volume, id: entry.card.id } })}
			>
				{m.boardDonateOne({ zenny: entry.zenny })}
			</Button>
		{/if}
		{#if !entry.card.owned && entry.available}
			<Button
				variant="primary"
				size="sm"
				type="button"
				class="tile-action"
				disabled={busy || !entry.canTake}
				aria-label="{cardName(entry.card)}: {m.boardTake({ price: entry.price })}"
				onclick={() => take(entry)}
			>
				{m.boardTake({ price: entry.price })}
			</Button>
		{/if}
		{#if !entry.card.owned}
			<button
				type="button"
				class="want"
				aria-pressed={!!entry.wanted}
				disabled={wantBusy === keyOf(entry)}
				aria-label={entry.wanted
					? m.boardWantRemove({ name: cardName(entry.card) })
					: m.boardWantAdd({ name: cardName(entry.card) })}
				onclick={() => toggleWant(entry)}
			>
				<span class="want-heart" aria-hidden="true">{entry.wanted ? '♥' : '♡'}</span>
				{m.boardWant()}
			</button>
		{/if}
	</li>
{/snippet}

<section class="share-board">
	<header class="shopfront">
		<div class="awning" aria-hidden="true"></div>
		<div class="shop-body">
			<img class="shopkeeper" src={shopkeeper} alt="" width="264" height="350" aria-hidden="true" />
			<div class="shop-talk">
				<h2 class="shop-name">{m.boardShopName()}</h2>
				<p class="shop-line" aria-live="polite">{shopLine}</p>
				<p class="intro">{m.boardIntro()}</p>
				<button
					type="button"
					class="help-button"
					aria-expanded={showHelp}
					aria-haspopup="dialog"
					aria-controls="card-share-help"
					onclick={() => (showHelp = true)}>{m.boardHelpOpen()}</button
				>
			</div>
		</div>
	</header>

	<div class="wallet">
		<div class="wallet-balance" bind:this={balanceEl}>
			<span class="wallet-label">{m.boardBalanceLabel()}</span>
			{#key bump}
				<strong class="wallet-amount" class:bump={bump > 0}
					>{shownBalance}<span class="zenny">{m.boardUnit()}</span></strong
				>
			{/key}
		</div>
		{#if earnedTotal}
			<p class="earned" aria-live="polite">{m.boardEarnedTotal({ amount: earnedTotal })}</p>
		{/if}
	</div>
	{#if welcome}
		<p class="welcome" role="status">{m.boardWelcome({ amount: welcome })}</p>
	{/if}

	{#if loadError}
		<p class="error" role="alert">{loadError}</p>
		<Button variant="secondary" type="button" onclick={load}>{m.retry()}</Button>
	{:else if !board}
		<Spinner />
	{:else}
		{#if summary.wantedInStock || summary.wantedByOthers}
			<ul class="notices">
				{#if summary.wantedInStock}
					<li>
						<button type="button" class="notice" onclick={() => (filter = 'want')}>
							<span aria-hidden="true">♥</span>{m.boardNoticeWantedInStock()}
						</button>
					</li>
				{/if}
				{#if summary.wantedByOthers}
					<li>
						<button type="button" class="notice" onclick={() => (filter = 'want')}>
							<span aria-hidden="true">🎁</span>{m.boardNoticeWantedByOthers()}
						</button>
					</li>
				{/if}
			</ul>
		{/if}

		<div class="bulk">
			{#if flying}
				<Button variant="secondary" type="button" onclick={() => finishFlight?.()}
					>{m.boardSkip()}</Button
				>
			{:else if summary.bulkCount}
				<Button
					variant="primary"
					type="button"
					disabled={busy}
					onclick={() => donate({ mode: 'all' })}
				>
					{#if busy}<Spinner
							size="sm"
							inline
							decorative
						/>{m.boardDonating()}{:else}{m.boardDonateAll({
							count: summary.bulkCount,
							amount: summary.bulkZenny,
						})}{/if}
				</Button>
				<p class="hint">{m.boardDonateAllNote()}</p>
			{:else}
				<p class="hint">{m.boardDonateAllNone()}</p>
			{/if}
			{#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
		</div>

		<div class="filters" role="group" aria-label={m.boardFilterLabel()}>
			{#each filters as f (f.id)}
				<button
					type="button"
					class="filter"
					aria-pressed={filter === f.id}
					onclick={() => (filter = f.id)}>{f.label()}</button
				>
			{/each}
		</div>

		{#if shown.length}
			<ul class="grid">
				{#each shown as entry (keyOf(entry))}
					{@render entryTile(entry)}
				{/each}
			</ul>
		{:else}
			<p class="hint empty">{m.boardFilterEmpty()}</p>
		{/if}
	{/if}
</section>

<div class="flight-layer" bind:this={layer} aria-hidden="true"></div>

{#if received}
	<CardDetailDialog
		initial={received}
		actor={did}
		onclose={(final) => {
			received = undefined;
			cardCollections.applyCard(did, final);
		}}
	/>
{/if}
{#if showHelp}
	<CardShareHelp id="card-share-help" onclose={() => (showHelp = false)} />
{/if}

<style>
	.share-board {
		display: grid;
		gap: 0.9rem;
		padding: 1rem;
	}
	/*
	 * 店先。日よけの縞と、店番の botたん。絵は既存のおすわり・なでられの2枚だけを使う。
	 * 縞はアクセント色から作るので、テーマを変えても店の色が追従する。
	 */
	.shopfront {
		position: relative;
		overflow: hidden;
		border: 1px solid var(--panel-border);
		border-radius: var(--radius-l);
		background:
			radial-gradient(120% 90% at 0% 100%, var(--accent-softer), transparent 60%), var(--panel-bg);
		box-shadow: var(--shadow-panel);
	}
	.awning {
		block-size: 26px;
		background: repeating-linear-gradient(90deg, var(--accent) 0 28px, var(--bg-raised) 28px 56px);
		/* 下端を波形に切って、日よけの布らしくする。 */
		-webkit-mask:
			linear-gradient(#000 0 0) top / 100% 16px no-repeat,
			radial-gradient(14px 10px at 14px 16px, #000 98%, transparent) 0 0 / 28px 26px repeat-x;
		mask:
			linear-gradient(#000 0 0) top / 100% 16px no-repeat,
			radial-gradient(14px 10px at 14px 16px, #000 98%, transparent) 0 0 / 28px 26px repeat-x;
	}
	.shop-body {
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: end;
		gap: 0.25rem 0.9rem;
		padding: 0.2rem 1rem 0 0.6rem;
	}
	.shopkeeper {
		inline-size: clamp(84px, 22vw, 132px);
		block-size: auto;
		image-rendering: pixelated;
		align-self: end;
	}
	.shop-talk {
		display: grid;
		gap: 0.45rem;
		justify-items: start;
		padding-block: 0.6rem 1rem;
	}
	.shop-name {
		margin: 0;
		font-size: 1.1rem;
		font-weight: 800;
		color: var(--text-strong);
	}
	/* 店番の吹き出し。botたんの側（左下）にしっぽを向ける。 */
	.shop-line {
		position: relative;
		margin: 0;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--bubble-bot-border);
		border-radius: var(--radius-m);
		background: var(--bubble-bot-bg);
		color: var(--text);
		font-weight: 700;
		font-size: 0.9rem;
	}
	.shop-line::before {
		content: '';
		position: absolute;
		inset-block-end: 10px;
		inset-inline-start: -7px;
		inline-size: 12px;
		block-size: 12px;
		border-inline-start: 1px solid var(--bubble-bot-border);
		border-block-end: 1px solid var(--bubble-bot-border);
		background: var(--bubble-bot-bg);
		transform: rotate(45deg);
	}
	.wallet {
		position: sticky;
		top: var(--mobile-header-h, 0);
		z-index: 2;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 1rem;
		border: 1px solid var(--panel-border);
		border-radius: var(--radius-m);
		/* 上に貼り付くので、下を流れるカードが透けないよう不透明にする（--panel-bg は透明）。 */
		background: var(--bg-raised);
		box-shadow: var(--shadow-panel);
	}
	.wallet-balance {
		display: grid;
	}
	.wallet-label {
		color: var(--text-faint);
		font-size: 0.75rem;
	}
	.wallet-amount {
		font-size: 1.6rem;
		font-variant-numeric: tabular-nums;
		color: var(--text-strong);
	}
	.wallet-amount.bump {
		animation: wallet-bump 260ms ease-out;
	}
	.zenny {
		margin-inline-start: 0.2em;
		color: var(--accent-strong);
		font-size: 0.85em;
	}
	.earned {
		color: var(--accent-strong);
		font-weight: 800;
		font-size: 1.2rem;
		animation: earned-pop 600ms ease-out;
	}
	/* ゼンカツの「あそびかた」と同じ見た目にそろえる。 */
	.help-button {
		min-height: 44px;
		padding: 10px 18px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--bg-raised);
		color: var(--text);
		font-weight: 700;
		letter-spacing: 0.02em;
	}
	.intro,
	.hint {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.85rem;
	}
	.welcome {
		padding: 0.6rem 0.8rem;
		border-radius: var(--radius-s);
		background: var(--accent-softer);
		color: var(--text-strong);
		font-weight: 700;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
	.notices {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.notice {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 44px;
		padding: 0.45rem 0.9rem;
		border: 1px solid var(--accent-border);
		border-radius: var(--radius-pill);
		background: var(--accent-softer);
		color: var(--accent-strong);
		font-weight: 700;
		font-size: 0.85rem;
	}
	.bulk {
		display: grid;
		gap: 0.4rem;
		justify-items: start;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.filter {
		min-height: 40px;
		padding: 0.35rem 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-pill);
		background: var(--bg-raised);
		color: var(--text-muted);
		font-weight: 700;
		font-size: 0.85rem;
	}
	.filter[aria-pressed='true'] {
		border-color: var(--accent-border);
		background: var(--accent-soft);
		color: var(--accent-strong);
	}
	.empty {
		padding: 1.5rem 0;
		text-align: center;
	}
	/* 棚。カードの下に棚板を敷き、値札を下げる。 */
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
		gap: 1.2rem 0.8rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.tile {
		display: grid;
		gap: 0.4rem;
		align-content: start;
	}
	.tile-card {
		padding-block-end: 0.45rem;
		border-block-end: 5px solid var(--line-strong);
		border-radius: 0 0 4px 4px;
	}
	.tile.muted .tile-card :global(.card) {
		opacity: 0.45;
	}
	.tag {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.75rem;
	}
	.price {
		margin-inline-start: auto;
		padding: 0.05rem 0.5rem 0.05rem 0.7rem;
		border: 1px dashed var(--accent-border);
		border-radius: 3px 8px 8px 3px;
		background: var(--bg-raised);
		color: var(--text-strong);
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.price small {
		margin-inline-start: 0.15em;
		color: var(--accent-strong);
		font-size: 0.8em;
	}
	.badge {
		padding: 0.05rem 0.45rem;
		border-radius: var(--radius-pill);
		font-weight: 700;
	}
	.badge.stock {
		background: var(--success-soft);
		color: var(--success);
	}
	.badge.none {
		background: var(--bg-inset);
		color: var(--text-faint);
	}
	.badge.owned {
		background: var(--accent-softer);
		color: var(--accent-strong);
	}
	.spare {
		color: var(--text-muted);
	}
	.wanted-note {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		margin: 0;
		color: var(--accent-strong);
		font-size: 0.78rem;
		font-weight: 700;
	}
	.want {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		min-height: 36px;
		border: 1px solid var(--line);
		border-radius: var(--radius-pill);
		background: transparent;
		color: var(--text-muted);
		font-size: 0.8rem;
		font-weight: 700;
	}
	.want[aria-pressed='true'] {
		border-color: var(--accent-border);
		background: var(--accent-softer);
		color: var(--accent-strong);
	}
	.want-heart {
		font-size: 1rem;
		line-height: 1;
	}
	/* 受け取る（primary）と寄付（secondary）は、タイルの幅いっぱいに並べる。 */
	:global(.tile-action) {
		inline-size: 100%;
	}
	.flight-layer {
		position: fixed;
		inset: 0;
		z-index: 50;
		pointer-events: none;
	}
	.flight-layer :global(.flyer) {
		position: fixed;
		inline-size: 36px;
		block-size: 52px;
		border-radius: 5px;
		background: var(--card-face);
		border: 2px solid var(--card-rarity-n);
		box-shadow: var(--shadow-pop);
		will-change: transform;
	}
	.flight-layer :global(.flyer.rarity-r) {
		border-color: var(--card-rarity-r);
	}
	.flight-layer :global(.flyer.rarity-sr) {
		border-color: var(--card-rarity-sr);
		box-shadow:
			0 0 12px var(--card-rarity-sr),
			var(--shadow-pop);
	}
	.flight-layer :global(.flyer.rarity-ur) {
		border-color: var(--card-rarity-ur);
		box-shadow:
			0 0 16px var(--card-rarity-ur),
			var(--shadow-pop);
	}
	.flight-layer :global(.flyer.rarity-aar) {
		border-color: var(--card-rarity-aar);
		box-shadow:
			0 0 22px var(--card-rarity-aar),
			var(--shadow-pop);
	}
	@keyframes wallet-bump {
		0% {
			transform: scale(1);
		}
		40% {
			transform: scale(1.18);
		}
		100% {
			transform: scale(1);
		}
	}
	@keyframes earned-pop {
		0% {
			transform: scale(0.6);
			opacity: 0;
		}
		60% {
			transform: scale(1.15);
			opacity: 1;
		}
		100% {
			transform: scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.wallet-amount.bump,
		.earned {
			animation: none;
		}
	}
</style>
