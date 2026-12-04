<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		ApiRequestError,
		drawOmikuji,
		getOmikuji,
		getOmikujiBoard,
		isAuthorizationError,
		tieOmikuji,
	} from '$lib/api/appview';
	import type {
		ActorView,
		OmikujiBoardView,
		OmikujiKnotView,
		OmikujiPaperView,
	} from '$lib/api/types';
	import { createOmikujiRecord } from '$lib/atproto/records';
	import Button from '$lib/components/Button.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import PermissionRefreshButton from '$lib/components/PermissionRefreshButton.svelte';
	import OmikujiDialog from '$lib/components/seasonal/OmikujiDialog.svelte';
	import OmikujiPaper from '$lib/components/seasonal/OmikujiPaper.svelte';
	import OmikujiRope from '$lib/components/seasonal/OmikujiRope.svelte';
	import OmikujiShake from '$lib/components/seasonal/OmikujiShake.svelte';
	import { omikujiNumber } from '$lib/seasonal/omikuji';
	import { m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { omikujiYear } from '$lib/seasonal/calendar';
	import { markSeasonalSeen } from '$lib/seasonal/notice.svelte';

	/** 初凪（SEASON-08〜12）。最初の年より前は、紐だけを描いて開始を案内する。 */
	const FIRST_YEAR = 2027;
	const year = omikujiYear();
	const notStarted = year < FIRST_YEAR;
	const emptyBoard: OmikujiBoardView = {
		year,
		rows: 3,
		knotsPerRow: 8,
		drawOpen: false,
		knots: [],
		reservedSlots: [],
	};

	let board = $state<OmikujiBoardView>(emptyBoard);
	let loadError = $state('');
	let busy = $state(false);
	let actionError = $state('');
	let needsAuth = $state(false);
	let selected = $state<number>();
	let opened = $state<{ paper?: OmikujiPaperView; actor?: ActorView; muted?: boolean }>();
	let justTied = $state(false);
	// 箱を振る演出（SEASON-09）。結果が届いたら番号を渡し、演出が終わったら紙を開く。
	let shaking = $state(false);
	let drawnNumber = $state<number>();
	let unfold = $state(false);

	const mine = $derived(board.mine);
	const choosing = $derived(
		Boolean(board.drawOpen && mine && mine.slot === undefined && !mine.removed),
	);

	async function load() {
		if (notStarted) return;
		try {
			board = await getOmikujiBoard(year);
			loadError = '';
		} catch {
			loadError = m.hatsunagiLoadError();
		}
	}

	onMount(() => {
		if (!notStarted && year === omikujiYear()) void markSeasonalSeen('hatsunagi', year);
	});
	$effect(() => {
		if (!$oauthReady) return;
		void $session?.did;
		void load();
	});
	// 解説は引いた直後に書かれるので、書き終わるまで少しずつ取り直す。
	$effect(() => {
		if (mine?.paper.commentStatus !== 'writing') return;
		const timer = setTimeout(() => void load(), 4_000);
		return () => clearTimeout(timer);
	});

	function fail(cause: unknown, fallback: string) {
		if (isAuthorizationError(cause)) needsAuth = true;
		actionError = fallback;
	}

	let pendingMine: OmikujiBoardView['mine'];
	async function draw() {
		if (busy) return;
		busy = true;
		actionError = '';
		drawnNumber = undefined;
		shaking = true;
		try {
			pendingMine = await drawOmikuji();
			drawnNumber = omikujiNumber(pendingMine.paper.title);
		} catch (cause) {
			shaking = false;
			fail(cause, m.hatsunagiDrawFailed());
		} finally {
			busy = false;
		}
	}

	function revealPaper() {
		shaking = false;
		if (!pendingMine) return;
		board = { ...board, mine: pendingMine };
		unfold = true;
	}

	async function saveRecord(slot: number) {
		try {
			await createOmikujiRecord(year, slot);
			justTied = true;
			await load();
		} catch (cause) {
			fail(cause, m.hatsunagiSaveFailed());
			await load();
		}
	}

	async function tie() {
		if (busy || selected === undefined) return;
		busy = true;
		actionError = '';
		try {
			const result = await tieOmikuji(selected);
			board = { ...board, mine: result };
			await saveRecord(selected);
			selected = undefined;
		} catch (cause) {
			if (cause instanceof ApiRequestError && cause.code === 'SlotTaken') {
				actionError = m.hatsunagiSlotTaken();
				selected = undefined;
				await load();
			} else fail(cause, m.hatsunagiTieFailed());
		} finally {
			busy = false;
		}
	}

	async function retrySave() {
		if (busy || mine?.slot === undefined) return;
		busy = true;
		actionError = '';
		await saveRecord(mine.slot);
		busy = false;
	}

	async function open(knot: OmikujiKnotView) {
		if (knot.muted || !knot.actor) {
			opened = { muted: true };
			return;
		}
		if (knot.actor.did === $session?.did && mine) {
			opened = { paper: mine.paper, actor: knot.actor };
			return;
		}
		opened = { actor: knot.actor };
		try {
			const result = await getOmikuji(knot.actor.did, year);
			opened = 'muted' in result ? { muted: true } : { paper: result, actor: result.actor };
		} catch {
			opened = undefined;
			actionError = m.hatsunagiNotFound();
		}
	}

	async function findMine() {
		await tick();
		const slot = mine?.slot;
		if (slot === undefined) return;
		document
			.querySelector(`[data-slot="${slot}"]`)
			?.scrollIntoView({ behavior: 'smooth', block: 'center' });
		(document.querySelector(`[data-slot="${slot}"]`) as HTMLElement | null)?.focus({
			preventScroll: true,
		});
	}
</script>

<PageHeader title={m.hatsunagiTitle()} />
<div class="page">
	<p class="lead">{m.hatsunagiDescription()}</p>

	<section class="status" aria-live="polite">
		{#if notStarted}
			<p>{m.hatsunagiNotStarted()}</p>
		{:else if loadError}
			<p role="alert">{loadError}</p>
		{:else if !$session}
			<p>{board.drawOpen ? m.hatsunagiLoginToDraw() : m.hatsunagiClosed()}</p>
			{#if board.drawOpen}<Button variant="primary" href="/login">{m.hatsunagiLogin()}</Button>{/if}
		{:else if mine?.removed}
			<p>{m.hatsunagiRemoved()}</p>
		{:else if mine && mine.slot !== undefined}
			{#if !mine.recordSaved}
				<p>{m.hatsunagiSaveFailed()}</p>
				<Button variant="primary" disabled={busy} onclick={retrySave}
					>{m.hatsunagiRetrySave()}</Button
				>
			{:else}
				<p>{justTied ? m.hatsunagiTied() : ''}</p>
				<div class="row">
					<Button variant="secondary" onclick={findMine}>{m.hatsunagiFindMine()}</Button>
					<Button
						variant="ghost"
						onclick={() =>
							(opened = {
								paper: mine.paper,
								actor: board.knots.find((k) => k.slot === mine.slot)?.actor,
							})}>{m.hatsunagiOpenMine()}</Button
					>
				</div>
			{/if}
		{:else if mine}
			<OmikujiPaper paper={mine.paper} {unfold} />
			{#if choosing}
				<p class="choose">{m.hatsunagiChoosePlace()}</p>
				<Button variant="primary" disabled={busy || selected === undefined} onclick={tie}>
					{busy ? m.hatsunagiTying() : m.hatsunagiTieHere()}
				</Button>
			{:else}
				<p>{m.hatsunagiClosed()}</p>
			{/if}
		{:else if board.drawOpen}
			<Button variant="primary" size="lg" disabled={busy} onclick={draw}>
				{busy ? m.hatsunagiDrawing() : m.hatsunagiDraw()}
			</Button>
		{:else}
			<p>{m.hatsunagiClosed()}</p>
		{/if}
		{#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
		{#if needsAuth}
			<p>{m.hatsunagiNeedsAuth()}</p>
			<PermissionRefreshButton />
		{/if}
	</section>

	<OmikujiRope
		{board}
		myDid={$session?.did}
		{choosing}
		{selected}
		onopen={open}
		onchoose={(slot) => (selected = slot)}
	/>
</div>

{#if shaking}
	<OmikujiShake number={drawnNumber} onfinish={revealPaper} />
{/if}

{#if opened}
	<OmikujiDialog
		paper={opened.paper}
		actor={opened.actor}
		muted={opened.muted ||
			(opened.actor
				? mutes.hasActor(opened.actor.did) && opened.actor.did !== $session?.did
				: false)}
		onclose={() => (opened = undefined)}
	/>
{/if}

<style>
	.page {
		display: grid;
		gap: 1rem;
		padding: 1rem;
		max-width: 760px;
	}
	.lead {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.status {
		display: grid;
		gap: 0.7rem;
		justify-items: center;
		text-align: center;
	}
	.status p {
		margin: 0;
	}
	.choose {
		font-weight: 700;
	}
	.row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
		justify-content: center;
	}
	.error {
		color: var(--danger);
		font-size: 0.85rem;
	}
</style>
