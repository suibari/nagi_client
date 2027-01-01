<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { get } from 'svelte/store';
	import { page } from '$app/state';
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
		OmikujiMineView,
		OmikujiPaperView,
	} from '$lib/api/types';
	import {
		createOmikujiRecord,
		omikujiPaperRecord,
		syncOmikujiRecordPaper,
	} from '$lib/atproto/records';
	import Button from '$lib/components/Button.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import PermissionRefreshButton from '$lib/components/PermissionRefreshButton.svelte';
	import GuestOmikujiPaper from '$lib/components/seasonal/GuestOmikujiPaper.svelte';
	import OmikujiDialog from '$lib/components/seasonal/OmikujiDialog.svelte';
	import OmikujiEventShare from '$lib/components/seasonal/OmikujiEventShare.svelte';
	import OmikujiPaper from '$lib/components/seasonal/OmikujiPaper.svelte';
	import OmikujiRope from '$lib/components/seasonal/OmikujiRope.svelte';
	import OmikujiShake from '$lib/components/seasonal/OmikujiShake.svelte';
	import SeasonPreviewBanner from '$lib/components/seasonal/SeasonPreviewBanner.svelte';
	import { isRateLimited } from '$lib/api/rate-limit';
	import { GuestOmikuji } from '$lib/seasonal/guest-omikuji.svelte';
	import { omikujiNumber } from '$lib/seasonal/omikuji';
	import { m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import {
		oauthReady,
		session,
		setOAuthReturnTo,
		type OAuthSession,
	} from '$lib/oauth/session.svelte';
	import { omikujiYear } from '$lib/seasonal/calendar';
	import { markSeasonalSeen } from '$lib/seasonal/notice.svelte';
	import {
		hatsunagiPreviewYear,
		isSeasonPreview,
		seasonPreviewRequested,
	} from '$lib/seasonal/preview';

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
	let opened = $state<{
		paper?: OmikujiPaperView;
		actor?: ActorView;
		muted?: boolean;
		unavailable?: boolean;
	}>();
	let justTied = $state(false);
	/** 控えを書き終えた時刻。AppView の取り込みは遅れるので、その間も失敗とは出さない（SEASON-09）。 */
	let recordWrittenAt = $state<number>();
	/** 控えの取り込みを待って、紐を取り直し続ける長さ。 */
	const RECORD_INGEST_WAIT_MS = 60_000;
	// 箱を振る演出（SEASON-09）。結果が届いたら番号を渡し、演出が終わったら紙を開く。
	let shaking = $state(false);
	let drawnNumber = $state<number>();
	let unfold = $state(false);
	let loadVersion = 0;
	let openVersion = 0;
	// 公開前プレビュー（SEASON-28）。
	const previewYear = untrack(() =>
		seasonPreviewRequested(page.url) ? hatsunagiPreviewYear() : undefined,
	);
	let previewing = $state(false);
	let previewDrawn = $state(false);

	// ゲストの紙（SEASON-29）。プレビューでは触らない。
	const guest = new GuestOmikuji();
	let pendingGuest: OmikujiPaperView | undefined;

	const mine = $derived(board.mine);
	const recordSaved = $derived(Boolean(mine?.recordSaved || recordWrittenAt !== undefined));
	const choosing = $derived(
		Boolean(board.drawOpen && mine && mine.slot === undefined && !mine.removed),
	);

	async function load() {
		if (notStarted) return;
		const viewer = get(session);
		const version = ++loadVersion;
		try {
			const result = await getOmikujiBoard(year);
			if (version !== loadVersion || get(session) !== viewer) return;
			board = result;
			loadError = '';
			syncPaper(viewer, result);
		} catch {
			if (version === loadVersion && get(session) === viewer) loadError = m.hatsunagiLoadError();
		}
	}

	// 控えの紙を合わせた（または合わせようとした）紙。同じ紙では表示のたびに読み書きしない。
	let syncedPaper: string | undefined;
	// 読んでから書くまでの間に次の取得が来ても、同じ控えを並行して書かないよう順に流す。
	let syncQueue = Promise.resolve();
	const paperKey = (viewer: OAuthSession, paper: OmikujiPaperView) =>
		`${viewer.did}\n${paper.year}\n${JSON.stringify(omikujiPaperRecord(paper))}`;

	/**
	 * 結んで紐に並んだ自分の紙を、控えに写し直す（SEASON-09）。解説が後から付いたときと、
	 * 紙の無い旧い控えのため。失敗しても紙は AppView から出せるので、画面には出さない。
	 */
	function syncPaper(viewer: OAuthSession | null, result: OmikujiBoardView) {
		const own = result.mine;
		if (!viewer || previewing || result.preview) return;
		if (!own || own.removed || !own.recordSaved || own.slot === undefined) return;
		syncQueue = syncQueue.then(async () => {
			const key = paperKey(viewer, own.paper);
			if (key === syncedPaper || get(session) !== viewer || previewing) return;
			syncedPaper = key;
			// 失敗したら、次に紙が変わったときか開き直したときにもう一度試す。
			await syncOmikujiRecordPaper(own.paper, viewer).catch(() => undefined);
		});
	}

	/** プレビューを頼み、運営者として返ってきたら true。それ以外は通常の表示へ戻す。 */
	async function loadPreview(viewer: OAuthSession): Promise<boolean> {
		if (previewYear === undefined) return false;
		const version = ++loadVersion;
		try {
			const result = await getOmikujiBoard(previewYear, { preview: true });
			if (version !== loadVersion || get(session) !== viewer) return true;
			if (!isSeasonPreview(result)) return false;
			// 書き込みへ進まないよう、引ける・自分の紙がある状態は受け取らない。
			board = { ...result, drawOpen: false, mine: undefined };
			previewing = true;
			return true;
		} catch {
			// 運営者でなければサーバーは未来の年を断る。通常の表示のままにする。
			return version !== loadVersion || get(session) !== viewer;
		}
	}

	async function start(viewer: OAuthSession | null) {
		if (viewer && (await loadPreview(viewer))) return;
		if (get(session) !== viewer) return;
		if (viewer && !notStarted && year === omikujiYear()) void markSeasonalSeen('hatsunagi', year);
		if (!viewer && !notStarted) guest.open(year);
		await load();
	}

	$effect(() => {
		if (!$oauthReady) return;
		const viewer = $session;
		board = emptyBoard;
		previewing = false;
		previewDrawn = false;
		opened = undefined;
		selected = undefined;
		pendingMine = undefined;
		pendingGuest = undefined;
		shaking = false;
		busy = false;
		needsAuth = false;
		justTied = false;
		recordWrittenAt = undefined;
		unfold = false;
		actionError = '';
		loadError = '';
		void untrack(() => start(viewer));
		return () => {
			loadVersion++;
			openVersion++;
			guest.close();
		};
	});
	// 解説が書き終わるまでと、書いた控えが紐に並ぶまで、少しずつ取り直す。結ぶ・保存の途中では、
	// まだ控えの無い紙が割り込まないよう止める。
	$effect(() => {
		if (previewing || busy || !mine) return;
		const ingesting =
			recordWrittenAt !== undefined &&
			!mine.recordSaved &&
			!mine.removed &&
			Date.now() - recordWrittenAt < RECORD_INGEST_WAIT_MS;
		if (mine.paper.commentStatus !== 'writing' && !ingesting) return;
		const timer = setTimeout(() => void load(), 4_000);
		return () => clearTimeout(timer);
	});

	function fail(cause: unknown, fallback: string) {
		if (isAuthorizationError(cause)) needsAuth = true;
		actionError = fallback;
	}

	let pendingMine: OmikujiBoardView['mine'];
	/** プレビューの「引く」。API を呼ばず、見本の紙で箱を振る演出から紙を開くまでを再生する。 */
	function drawPreview() {
		if (!board.previewPaper || shaking) return;
		previewDrawn = false;
		unfold = false;
		drawnNumber = omikujiNumber(board.previewPaper.title);
		shaking = true;
	}

	async function draw() {
		const viewer = get(session);
		if (!viewer || busy || previewing) return;
		busy = true;
		actionError = '';
		drawnNumber = undefined;
		shaking = true;
		try {
			const result = await drawOmikuji();
			if (get(session) !== viewer) return;
			pendingMine = result;
			drawnNumber = omikujiNumber(pendingMine.paper.title);
		} catch (cause) {
			if (get(session) !== viewer) return;
			shaking = false;
			fail(cause, m.hatsunagiDrawFailed());
		} finally {
			if (get(session) === viewer) busy = false;
		}
	}

	/** ゲストが引く（SEASON-29）。紙は端末に置き、紐には結ばない。 */
	async function drawGuest() {
		if (get(session) || busy || previewing) return;
		busy = true;
		actionError = '';
		drawnNumber = undefined;
		shaking = true;
		try {
			const paper = await guest.draw();
			if (get(session)) return;
			pendingGuest = paper;
			drawnNumber = omikujiNumber(paper.title);
		} catch (cause) {
			if (get(session)) return;
			shaking = false;
			if (cause instanceof ApiRequestError && cause.code === 'Closed')
				board = { ...board, drawOpen: false };
			else if (isRateLimited(cause))
				actionError = m.hatsunagiGuestRateLimited({
					minutes: Math.max(1, Math.ceil((cause.retryAfterMs ?? 0) / 60_000)),
				});
			else actionError = m.hatsunagiGuestDrawFailed();
		} finally {
			if (!get(session)) busy = false;
		}
	}

	function revealPaper() {
		shaking = false;
		if (previewing) {
			previewDrawn = true;
			unfold = true;
			return;
		}
		if (pendingGuest) {
			guest.reveal(pendingGuest);
			pendingGuest = undefined;
			unfold = true;
			return;
		}
		if (!pendingMine) return;
		board = { ...board, mine: pendingMine };
		pendingMine = undefined;
		unfold = true;
	}

	/** 控えを保存し、終わってから結果を画面へ出す。途中の「まだ保存していない」紙は出さない。 */
	async function saveRecord(viewer: OAuthSession, result: OmikujiMineView, slot: number) {
		if (get(session) !== viewer || previewing) return;
		const { paper } = result;
		try {
			await createOmikujiRecord(paper.year, slot, paper);
		} catch (cause) {
			if (get(session) !== viewer) return;
			await load();
			if (get(session) !== viewer) return;
			// 紐を取り直せなくても、結ぶ要求は通っているので、選び直しには戻さない。
			if (loadError) board = { ...board, mine: result };
			if (!board.mine?.recordSaved) fail(cause, m.hatsunagiSaveFailed());
			return;
		}
		syncedPaper = paperKey(viewer, paper);
		if (get(session) !== viewer) return;
		recordWrittenAt = Date.now();
		justTied = true;
		board = { ...board, mine: result };
		await load();
	}

	async function tie() {
		const viewer = get(session);
		if (!viewer || busy || selected === undefined || previewing) return;
		busy = true;
		actionError = '';
		loadVersion++; // 結ぶ前に始めた取得の結果は使わない。
		let tied = false;
		try {
			const result = await tieOmikuji(selected);
			if (get(session) !== viewer) return;
			tied = true;
			if (result.slot === undefined) throw new Error('Missing assigned omikuji slot');
			await saveRecord(viewer, result, result.slot);
			if (get(session) === viewer) selected = undefined;
		} catch (cause) {
			if (get(session) !== viewer) return;
			if (cause instanceof ApiRequestError && cause.code === 'SlotTaken') {
				actionError = m.hatsunagiSlotTaken();
				selected = undefined;
				await load();
			} else {
				// 結ぶ要求は通っていて割り当てだけ読めないときは、紐を取り直してから伝える。
				if (tied) await load();
				if (get(session) !== viewer) return;
				fail(cause, m.hatsunagiTieFailed());
			}
		} finally {
			if (get(session) === viewer) busy = false;
		}
	}

	async function retrySave() {
		const viewer = get(session);
		if (!viewer || busy || mine?.slot === undefined) return;
		busy = true;
		actionError = '';
		loadVersion++;
		await saveRecord(viewer, mine, mine.slot);
		if (get(session) === viewer) busy = false;
	}

	async function open(knot: OmikujiKnotView) {
		const viewer = get(session);
		const version = ++openVersion;
		if (previewing && knot.dummy) {
			opened = knot.paper ? { paper: knot.paper } : { unavailable: true };
			return;
		}
		if (knot.unavailable) {
			opened = { unavailable: true };
			return;
		}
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
			const result = await getOmikuji(knot.actor.did, board.year);
			if (get(session) !== viewer || version !== openVersion) return;
			opened =
				'muted' in result
					? { muted: true }
					: 'unavailable' in result
						? { unavailable: true }
						: { paper: result, actor: result.actor };
		} catch {
			if (get(session) !== viewer || version !== openVersion) return;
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
	{#if previewing}
		<SeasonPreviewBanner />
	{/if}
	<p class="lead">{m.hatsunagiIntro()}</p>

	<section class="status" aria-live="polite">
		{#if previewing}
			{#if previewDrawn && board.previewPaper}
				<OmikujiPaper paper={board.previewPaper} {unfold} />
			{/if}
			{#if board.previewPaper}
				<Button
					variant={previewDrawn ? 'secondary' : 'primary'}
					size={previewDrawn ? 'md' : 'lg'}
					disabled={shaking}
					onclick={drawPreview}>{m.hatsunagiDraw()}</Button
				>
			{/if}
		{:else if notStarted}
			<p>{m.hatsunagiNotStarted()}</p>
		{:else if !$session && guest.paper}
			<GuestOmikujiPaper {guest} {unfold} canTie={board.drawOpen} />
			{#if loadError}<p role="alert">{loadError}</p>{/if}
		{:else if loadError}
			<p role="alert">{loadError}</p>
		{:else if !$session}
			{#if board.drawOpen}
				<Button variant="primary" size="lg" disabled={busy} onclick={drawGuest}>
					{busy ? m.hatsunagiDrawing() : m.hatsunagiDraw()}
				</Button>
				<div class="guest-note">
					<p>{m.hatsunagiGuestDrawNote()}</p>
					<Button
						variant="ghost"
						size="sm"
						href="/login"
						onclick={() => setOAuthReturnTo('/hatsunagi')}>{m.hatsunagiLogin()}</Button
					>
				</div>
			{:else}
				<p>{m.hatsunagiClosed()}</p>
			{/if}
		{:else if mine?.removed}
			<p>{m.hatsunagiRemoved()}</p>
		{:else if mine && mine.slot !== undefined}
			{#if !recordSaved}
				<p>{busy ? m.hatsunagiTying() : m.hatsunagiSaveFailed()}</p>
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
			<div class="own">
				<OmikujiPaper paper={mine.paper} {unfold} />
				<OmikujiEventShare paper={mine.paper} />
			</div>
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
		onchoose={(slot) => {
			if (!busy) selected = slot;
		}}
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
		unavailable={opened.unavailable}
		onclose={() => {
			openVersion++;
			opened = undefined;
		}}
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
	.own {
		display: grid;
		gap: 1.5rem;
		inline-size: min(100%, 400px);
		padding-block-end: 0.5rem;
	}
	.choose {
		font-weight: 700;
	}
	.guest-note {
		display: grid;
		gap: 0.25rem;
		justify-items: center;
		inline-size: min(100%, 400px);
		text-wrap: balance;
		color: var(--text-muted);
		font-size: 0.85rem;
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
