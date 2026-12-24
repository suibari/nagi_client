<script lang="ts">
	import { getAdventPresent } from '$lib/api/appview';
	import type {
		ActorView,
		AdventCalendarView,
		AdventCardView,
		AdventOrnamentView,
	} from '$lib/api/types';
	import {
		ADVENT_CARD_DAYS,
		ADVENT_DAYS,
		ADVENT_PRESENT_OPENED_DAY,
		adventOrnamentMode,
		adventPresentCard,
		hideAdventOrnamentActors,
		hideSelectedAdventOrnaments,
		hideMutedAdventCards,
		unopenedOwnDays,
		type AdventLocale,
	} from '$lib/advent/advent';
	import { dateLocale, i18n, m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import AdventCardDialog from './AdventCardDialog.svelte';
	import AdventLetter from './AdventLetter.svelte';
	import AdventMutedDialog from './AdventMutedDialog.svelte';
	import AdventTree from './AdventTree.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * アドカレの本体。データの取り方（本番の AppView / 開発用のモック）から切り離してある。
	 *
	 * openedDays が null のあいだは、開封演出を出すかどうかを決めない（既読の読み込み待ち）。
	 */
	let {
		calendar,
		viewerDid,
		openedDays,
		initialDay,
		onopened,
		ondaychange,
		sharedPresent,
		loadPresent = getAdventPresent,
	}: {
		calendar: AdventCalendarView;
		viewerDid?: string;
		openedDays: readonly number[] | null;
		/** `?day=N` で開いたときのカード。 */
		initialDay?: number;
		/** 開封演出を見終えた（または飛ばした）自分のカードの日。 */
		onopened?: (days: number[]) => void;
		/** 拡大表示の日が変わった（URL の ?day= を合わせる）。 */
		ondaychange?: (day: number | undefined) => void;
		/** `?present=` で開いたプレゼントカードの値（SEASON-21）。 */
		sharedPresent?: string;
		/** プレゼントカードの取得。開発用ページではモックを渡す。 */
		loadPresent?: typeof getAdventPresent;
	} = $props();

	const locale = $derived<AdventLocale>(i18n.locale === 'ja' ? 'ja' : 'en');
	// SEASON-03: ミュートした相手のカードは伏せた日にする。
	const visible = $derived(
		hideMutedAdventCards(calendar, (did) => Boolean(viewerDid) && mutes.hasActor(did)),
	);
	const byDay = $derived(new Map(visible.cards.map((card) => [card.day, card])));

	// SEASON-18・19: みんなの飾り。ゲストとミュートした相手には人の情報を出さない。
	// カードに選ばれた人は番号付きの飾りで見えているので、みんなの飾りは出さない。
	const ornaments = $derived(
		hideSelectedAdventOrnaments(
			hideAdventOrnamentActors(calendar.ornaments ?? [], viewerDid, (did) => mutes.hasActor(did)),
			visible.cards,
		),
	);
	const ornamentMode = $derived(adventOrnamentMode(viewerDid));
	const lit = $derived(calendar.openedDay >= ADVENT_DAYS);
	const mineOrnament = $derived(
		viewerDid ? ornaments.find((o) => o.actor?.did === viewerDid) : undefined,
	);
	const chosen = $derived(
		Boolean(viewerDid) && visible.cards.some((card) => card.actor.did === viewerDid),
	);
	let findMine = $state(0);
	let treeWrap = $state<HTMLElement>();
	function showMine() {
		const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		treeWrap?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
		findMine += 1;
	}

	// SEASON-20: 自分あてのプレゼントカード。受け取った人は自分の飾りの人の情報から作り、
	// 取れなければ（古い応答など）公開の取得で補う。
	const presentToken = $derived(viewerDid ? calendar.present?.token : undefined);
	let fetchedPresentActor = $state<ActorView | undefined>();
	$effect(() => {
		const token = presentToken;
		if (!token || mineOrnament?.actor) return;
		void loadPresent(token)
			.then((present) => {
				if (token === presentToken) fetchedPresentActor = present.actor;
			})
			.catch(() => {});
	});
	const presentCard = $derived.by<AdventCardView | undefined>(() => {
		const actor = mineOrnament?.actor ?? fetchedPresentActor;
		return presentToken && actor
			? adventPresentCard(actor, calendar.year, calendar.present?.message)
			: undefined;
	});
	let presentOpen = $state(false);
	let presentLetter = $state(false);
	/** ほかの人の飾りから開いた、その人のプレゼントカード（SEASON-27）。 */
	let personPresent = $state<AdventCardView | undefined>();
	function openPersonPresent({ actor, present }: AdventOrnamentView) {
		if (!actor || !present) return;
		arrivedFromLetter = false;
		selectedDay = undefined;
		personPresent = adventPresentCard(actor, calendar.year, present.message);
	}

	// SEASON-21: シェアされたプレゼントカード。ミュートした相手のものは伏せる。
	let shared = $state<
		{ kind: 'card'; card: AdventCardView } | { kind: 'muted' } | { kind: 'missing' } | undefined
	>();
	$effect(() => {
		const token = sharedPresent;
		if (!token) return;
		void loadPresent(token)
			.then((present) => {
				shared =
					viewerDid && mutes.hasActor(present.actor.did)
						? { kind: 'muted' }
						: {
								kind: 'card',
								card: adventPresentCard(present.actor, present.year, present.message),
							};
			})
			.catch(() => {
				shared = { kind: 'missing' };
			});
	});
	const sharedIsMine = $derived(
		shared?.kind === 'card' && Boolean(viewerDid) && shared.card.actor.did === viewerDid,
	);

	// svelte-ignore state_referenced_locally
	let selectedDay = $state<number | undefined>(initialDay);
	let letterDay = $state<number | undefined>();
	let arrivedFromLetter = $state(false);
	let letterDecided = false;

	$effect(() => {
		if (letterDecided || openedDays === null) return;
		letterDecided = true;
		const pending = unopenedOwnDays(visible.cards, viewerDid, openedDays);
		if (!pending.length) {
			// 自分のカードの手紙が無ければ、プレゼントカードの手紙を1回だけ開ける（SEASON-20）。
			if (presentCard && !sharedPresent && !openedDays.includes(ADVENT_PRESENT_OPENED_DAY)) {
				presentLetter = true;
				selectedDay = undefined;
			}
			return;
		}
		// 何枚も溜まっていたら、いちばん新しい1枚だけ手紙で開ける（毎回開け続けさせない）。
		letterDay = pending[pending.length - 1];
		selectedDay = undefined;
	});

	const selected = $derived(selectedDay ? byDay.get(selectedDay) : undefined);
	const selectedMuted = $derived(
		selectedDay !== undefined && visible.mutedDays.includes(selectedDay) ? selectedDay : undefined,
	);
	const selectedUnavailable = $derived(
		selectedDay !== undefined && visible.unavailableDays.includes(selectedDay)
			? selectedDay
			: undefined,
	);
	const letterCard = $derived(letterDay ? byDay.get(letterDay) : undefined);

	function select(day: number) {
		arrivedFromLetter = false;
		selectedDay = day;
		ondaychange?.(day);
	}
	function closeCard() {
		selectedDay = undefined;
		presentOpen = false;
		personPresent = undefined;
		shared = undefined;
		ondaychange?.(undefined);
	}
	function openPresent() {
		arrivedFromLetter = false;
		selectedDay = undefined;
		presentOpen = true;
	}
	function presentLetterFinished() {
		presentLetter = false;
		onopened?.([ADVENT_PRESENT_OPENED_DAY]);
		arrivedFromLetter = true;
		presentOpen = true;
	}
	function letterFinished() {
		const day = letterDay;
		letterDay = undefined;
		if (!day) return;
		onopened?.(unopenedOwnDays(visible.cards, viewerDid, openedDays ?? []));
		arrivedFromLetter = true;
		selectedDay = day;
		ondaychange?.(day);
	}

	const nextOpen = $derived(
		calendar.nextOpenAt
			? new Date(calendar.nextOpenAt).toLocaleString(dateLocale(), {
					month: 'long',
					day: 'numeric',
					hour: '2-digit',
					minute: '2-digit',
				})
			: undefined,
	);
</script>

<section class="advent-scene">
	<div class="sky" aria-hidden="true"></div>
	<p class="status">
		{#if calendar.openedDay === 0}
			{m.adventBeforeStart()}
		{:else if calendar.openedDay === ADVENT_CARD_DAYS && nextOpen}
			{m.adventNextLighting({ when: nextOpen })}
		{:else if calendar.openedDay < ADVENT_DAYS && nextOpen}
			{m.adventNextOpen({ when: nextOpen })}
		{:else}
			{m.adventComplete()}
		{/if}
	</p>
	<div class="tree-wrap" bind:this={treeWrap}>
		<AdventTree
			cards={visible.cards}
			mutedDays={visible.mutedDays}
			unavailableDays={visible.unavailableDays}
			openedDay={calendar.openedDay}
			{viewerDid}
			onselect={select}
			{ornaments}
			{ornamentMode}
			{findMine}
			onopenmine={presentCard ? openPresent : undefined}
			onopenpresent={viewerDid ? openPersonPresent : undefined}
		/>
	</div>
	<div class="everyone">
		<p class="everyone-note">
			{#if !lit}
				{m.adventOrnamentsBefore()}
			{:else if presentCard}
				{m.adventPresentArrived()}
			{:else if ornaments.length}
				{m.adventOrnamentsLit()}
			{/if}
		</p>
		{#if (lit && (mineOrnament || chosen)) || presentCard}
			<div class="everyone-actions">
				{#if presentCard}
					<button type="button" class="advent-action primary" onclick={openPresent}>
						<Icon name="gift" size={18} />
						{m.adventOpenPresent()}
					</button>
				{/if}
				{#if lit && (mineOrnament || chosen)}
					<button type="button" class="advent-action" onclick={showMine}>
						<Icon name="search" size={18} />
						{m.adventFindMine()}
					</button>
				{/if}
			</div>
		{/if}
	</div>
</section>

{#if letterCard}
	<AdventLetter card={letterCard} {locale} onfinish={letterFinished} />
{:else if presentLetter && presentCard}
	<AdventLetter card={presentCard} {locale} onfinish={presentLetterFinished} />
{:else if presentOpen && presentCard && presentToken}
	<AdventCardDialog
		{viewerDid}
		card={presentCard}
		present={presentToken}
		arrived={arrivedFromLetter}
		onclose={closeCard}
	/>
{:else if personPresent}
	<AdventCardDialog {viewerDid} card={personPresent} gift onclose={closeCard} />
{:else if shared?.kind === 'card' && sharedPresent}
	<AdventCardDialog
		{viewerDid}
		card={shared.card}
		present={sharedIsMine && presentToken ? presentToken : sharedPresent}
		onclose={closeCard}
	/>
{:else if shared}
	<AdventMutedDialog
		day={ADVENT_DAYS}
		reason={shared.kind === 'muted' ? 'muted' : 'missing'}
		onclose={closeCard}
	/>
{:else if selected}
	<AdventCardDialog {viewerDid} card={selected} arrived={arrivedFromLetter} onclose={closeCard} />
{:else if selectedMuted !== undefined}
	<AdventMutedDialog day={selectedMuted} onclose={closeCard} />
{:else if selectedUnavailable !== undefined}
	<AdventMutedDialog day={selectedUnavailable} reason="unavailable" onclose={closeCard} />
{/if}

<style>
	.advent-scene {
		position: relative;
		overflow: hidden;
		display: grid;
		justify-items: center;
		gap: 8px;
		padding: 20px 16px 28px;
		border-radius: var(--radius-l);
		background: linear-gradient(180deg, var(--advent-night-deep), var(--advent-night) 70%);
		color: var(--advent-cream);
		isolation: isolate;
	}
	.sky {
		position: absolute;
		inset: 0;
		z-index: -1;
		background-image:
			radial-gradient(circle at 12% 18%, var(--advent-snow) 1px, transparent 1.6px),
			radial-gradient(circle at 64% 9%, var(--advent-snow) 1.2px, transparent 1.8px),
			radial-gradient(circle at 38% 44%, var(--advent-snow) 0.8px, transparent 1.4px),
			radial-gradient(circle at 86% 36%, var(--advent-snow) 1px, transparent 1.6px);
		background-size: 120px 120px;
		opacity: 0.45;
	}
	.status {
		margin: 0;
		font-size: 0.95rem;
		color: var(--advent-gold-soft);
		text-align: center;
	}
	.tree-wrap {
		inline-size: min(100%, 560px);
		scroll-margin-block: 80px;
	}
	.everyone {
		display: grid;
		justify-items: center;
		gap: 10px;
		inline-size: min(100%, 560px);
	}
	.everyone-note {
		margin: 0;
		font-size: 0.9rem;
		line-height: 1.6;
		color: var(--advent-cream-muted);
		text-align: center;
	}
	.everyone-note:empty {
		display: none;
	}
	.everyone-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.advent-action {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-block-size: 40px;
		padding: 8px 16px;
		border: 1px solid var(--advent-pine-light);
		border-radius: 999px;
		background: transparent;
		color: var(--advent-cream);
		font: inherit;
		font-size: 0.92rem;
		font-weight: 700;
		cursor: pointer;
	}
	.advent-action:hover {
		background: var(--advent-pine-dark);
	}
	.advent-action.primary {
		border-color: var(--advent-gold);
		background: var(--advent-gold);
		color: var(--advent-night-deep);
	}
	.advent-action.primary:hover {
		background: var(--advent-gold-soft);
	}
	.advent-action:focus-visible {
		outline: 2px solid var(--advent-light);
		outline-offset: 2px;
	}
</style>
