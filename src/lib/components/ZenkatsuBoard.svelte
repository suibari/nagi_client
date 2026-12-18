<script lang="ts">
	import { notifyReauthFailure } from '$lib/oauth/reauthorize-failure';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { untrack } from 'svelte';
	import { isAuthorizationError, getZenkatsu } from '$lib/api/appview';
	import type {
		CardAttribute,
		CardView,
		ZenkatsuFeed,
		ZenkatsuPlayableCard,
		ZenkatsuSubmissionView,
	} from '$lib/api/types';
	import { cardCollections } from '$lib/cards/collection.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { markZenkatsuPlayed, updateZenkatsuNotice } from '$lib/zenkatsu/notice';
	import { createZenkatsu } from '$lib/atproto/records';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { session, setOAuthReturnTo, signIn } from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';
	import AffirmationCard from './AffirmationCard.svelte';
	import CardBotReview from './CardBotReview.svelte';
	import CardDetailDialog from './CardDetailDialog.svelte';
	import CardItemReactions from './CardItemReactions.svelte';
	import AvatarLink from './AvatarLink.svelte';
	import ZenkatsuPlay from './ZenkatsuPlay.svelte';
	import ZenkatsuDevReset from './ZenkatsuDevReset.svelte';
	import ZenkatsuMarks from './ZenkatsuMarks.svelte';
	import ZenkatsuNote from './ZenkatsuNote.svelte';
	import ZenkatsuHelp from './ZenkatsuHelp.svelte';
	import ZenkatsuFlow from './ZenkatsuFlow.svelte';

	/** 属性名はカード面と同じ訳語を使う（「追い風: dark」と生で出さない）。 */
	const ATTRIBUTE_LABEL: Record<CardAttribute, () => string> = {
		light: m.cardAttributeLight,
		dark: m.cardAttributeDark,
		fire: m.cardAttributeFire,
		water: m.cardAttributeWater,
		wind: m.cardAttributeWind,
		earth: m.cardAttributeEarth,
	};

	/**
	 * ゼンカツ！の盤面。お題 → プレイ → その日の記録（新着順）。
	 *
	 * **スコアも順位も出さない。** 出した札と botたんの総評だけを並べる。順位を出した瞬間に
	 * 下位を黙って否定することになり、全肯定と正面から衝突する（docs/zenkatsu.md 1章）。
	 */

	let feed = $state<ZenkatsuFeed | undefined>();
	// 知らない属性の値でも盤面ごと落とさず、おすすめ属性の行だけ出さない。
	const recommendedAttribute = $derived(
		feed ? ATTRIBUTE_LABEL[feed.theme.attribute as CardAttribute]?.() : undefined,
	);
	let loading = $state(true);
	let error = $state('');
	/** 見ている日付。undefined なら今日。 */
	let date = $state<string | undefined>();
	let picking = $state(false);
	let showGuide = $state(false);
	let loadingMore = $state(false);
	let viewerLoading = $state(false);
	let viewerSlow = $state(false);
	let viewerFailed = $state(false);
	let needsAuthorization = $state(false);
	let reauthBusy = $state(false);
	/**
	 * 記録の札をタップしたときの拡大表示。**他人の札なので `draw` も `actor` も渡さない**
	 * （ドロー演出は自分が引いた瞬間のもので、botたんコメントは持ち主にしか出ない）。
	 */
	let opened = $state<CardView>();

	const keyOf = (c: { volume: number; id: number }) => `${c.volume}:${c.id}`;

	const VIEWER_SLOW_MS = 8_000;
	const VIEWER_TIMEOUT_MS = 60_000;
	let loadVersion = 0;
	let viewerForDid = $state<string | undefined>();
	/** 表示中の回答を AppView がミュートで絞ったときの mutes.version。公開の応答なら undefined。 */
	let submissionsMutesVersion = $state<number | undefined>();
	// AppView の絞り込みが届くまでは、公開の応答から仮に隠す（PROFILE-05）。
	let submissions = $derived(
		!feed
			? []
			: submissionsMutesVersion === mutes.version
				? feed.submissions
				: feed.submissions.filter((s) => !mutes.hidesProvisionally(s.author.did)),
	);

	/**
	 * @param next  追加読み込みのカーソル。
	 * @param quiet 取り直している間も今の記録を出したままにする（「…」で画面を潰さない）。
	 */
	async function load(next?: string, quiet = false) {
		const version = ++loadVersion;
		loading = !next && !quiet;
		error = '';
		const currentDid = $session?.did;
		const signedIn = !!currentDid;
		const requestMutesVersion = mutes.version;
		viewerLoading = signedIn;
		viewerSlow = false;
		viewerFailed = false;
		needsAuthorization = false;
		const params = {
			...(date ? { date } : {}),
			...(next ? { cursor: next } : {}),
		};
		let received = false;
		let authenticated = false;
		async function fetchFeed(publicOnly: boolean) {
			let result: ZenkatsuFeed;
			try {
				const request = getZenkatsu(params, { publicOnly, requireViewer: signedIn && !publicOnly });
				if (publicOnly || !signedIn) {
					result = await request;
				} else {
					// PDS の応答が止まってもプレイ情報の表示を待ち続けない。
					let timer: ReturnType<typeof setTimeout> | undefined;
					const slowTimer = setTimeout(() => {
						if (version === loadVersion && !feed?.viewer) viewerSlow = true;
					}, VIEWER_SLOW_MS);
					try {
						result = await Promise.race([
							request,
							new Promise<never>((_, reject) => {
								timer = setTimeout(
									() => reject(new Error('Viewer request timed out')),
									VIEWER_TIMEOUT_MS,
								);
							}),
						]);
					} finally {
						clearTimeout(timer);
						clearTimeout(slowTimer);
					}
				}
			} catch (cause) {
				if (!publicOnly && signedIn && version === loadVersion) {
					viewerFailed = true;
					needsAuthorization = isAuthorizationError(cause);
				}
				throw cause;
			} finally {
				if (!publicOnly && version === loadVersion) {
					viewerLoading = false;
					viewerSlow = false;
				}
			}

			// お題の無い応答は取得失敗として扱う。盤面はお題を前提に描くので、受け取ると描画ごと落ちる。
			if (!result?.theme) throw new Error('Zenkatsu feed has no theme');
			// 日付・セッションが変わったあとの古い応答や、viewer を消す遅い公開応答は使わない。
			if (version !== loadVersion || (publicOnly && authenticated)) return;
			authenticated = !publicOnly;
			if (!publicOnly && signedIn && !result.viewer) viewerFailed = true;
			if (!publicOnly && result.viewer) viewerForDid = currentDid;
			if (!publicOnly && result.viewer && currentDid)
				updateZenkatsuNotice(currentDid, result.theme.themeDate, result.viewer.submitted);
			received = true;
			const incoming = result.submissions ?? [];
			const previousViewer =
				publicOnly &&
				viewerForDid === currentDid &&
				feed?.theme.themeDate === result.theme.themeDate
					? feed.viewer
					: undefined;
			const filtered = !publicOnly && signedIn;
			if (!next) submissionsMutesVersion = filtered ? requestMutesVersion : undefined;
			else if (!filtered) submissionsMutesVersion = undefined;
			feed =
				next && feed
					? { ...result, submissions: [...feed.submissions, ...incoming] }
					: {
							...result,
							submissions: incoming,
							...(previousViewer ? { viewer: previousViewer } : {}),
						};
			loading = false;
		}
		// ログイン済みでページ遷移した場合も、お題は PDS/OAuth の応答を待たずに表示する。
		const requests = [fetchFeed(false)];
		if (signedIn && !next && (!quiet || !feed)) requests.push(fetchFeed(true));
		await Promise.allSettled(requests);
		if (version !== loadVersion) return;
		if (!received && (!quiet || !feed)) error = m.zenkatsuFetchFailed();
		loading = false;
		loadingMore = false;
	}

	/**
	 * 取得済みの条件（日付＋見ている人）。
	 *
	 * OAuth の復元は **盤面を出したあとに**終わる。素で load() を呼び直すと、一度出した
	 * お題が「…」に戻り、ログインしている人だけ数秒の空白を見ることになる。お題は公開
	 * 情報で未ログインの取得と同じものが返るので、ここは静かに差し替える。日付を変えた
	 * ときは別の日を取りに行くので、今までどおり画面を伏せる。
	 */
	let loadedFor: string | undefined;
	$effect(() => {
		const day = date ?? '';
		const key = `${day}\u0000${$session?.did ?? ''}`;
		if (loadedFor === key) return;
		const sameDay = loadedFor?.startsWith(`${day}\u0000`) ?? false;
		loadedFor = key;
		untrack(() => void load(undefined, sameDay));
	});
	$effect(() => {
		const did = $session?.did;
		if (did) void cardCollections.ensure(did);
	});

	// 手札の定義は図鑑（getCards）から引く。playable は「どれを何枚出せるか」だけを持つ。
	let collection = $derived($session ? cardCollections.view($session.did) : undefined);
	let cardByKey = $derived(
		new Map<string, CardView>(
			[...(collection?.cards ?? []), ...(collection?.anniversaryCards ?? [])].map((c) => [
				keyOf(c),
				c,
			]),
		),
	);
	let playable = $derived(feed?.viewer?.playable ?? []);
	// 出せるもの、自分のカード、おためしの順。同じ組の中は図鑑の順を崩さない。
	const handRank = (p: ZenkatsuPlayableCard) => (p.available > 0 ? 0 : 2) + (p.trial ? 1 : 0);
	let hand = $derived(
		playable
			.map((p) => ({ p, card: cardByKey.get(keyOf(p)) }))
			.filter((e): e is { p: ZenkatsuPlayableCard; card: CardView } => !!e.card)
			.sort((a, b) => handRank(a.p) - handRank(b.p)),
	);
	let maxCards = $derived(feed?.viewer?.maxCards ?? 3);
	let canPlay = $derived(
		!!$session &&
			viewerForDid === $session.did &&
			!!feed?.viewer &&
			!feed.viewer.submitted &&
			!date,
	);

	async function submit(cards: { volume: number; id: number }[], note?: string) {
		if (!feed) throw new Error('Missing theme');
		const result = await createZenkatsu(feed.theme.themeDate, cards, note);
		markZenkatsuPlayed(feed.theme.themeDate);
		// 提出後の再取得が失敗しても、成功した提出を再送させない。
		if (feed.viewer) feed = { ...feed, viewer: { ...feed.viewer, submitted: true } };
		void load();
		if ($session) void cardCollections.refresh($session.did).catch(() => {});
		return result.data.uri;
	}

	async function reauthorize() {
		if (!$session || reauthBusy) return;
		reauthBusy = true;
		setOAuthReturnTo('/cards');
		try {
			await signIn($session.did, { ...(await grantedOptIns()), refreshPermissions: true });
		} catch (cause) {
			notifyReauthFailure(cause);
		} finally {
			reauthBusy = false;
		}
	}

	const commentOf = (s: ZenkatsuSubmissionView) =>
		(i18n.locale === 'ja' ? s.commentJa : s.commentEn) || s.commentJa || s.commentEn;
	const shiftDate = (base: string, days: number) => {
		const d = new Date(`${base}T00:00:00Z`);
		d.setUTCDate(d.getUTCDate() + days);
		return d.toISOString().slice(0, 10);
	};
</script>

<!--
	ロゴはページの顔なので、読み込みを待たずに出す（空白から始めない）。
	ロゴの下に何のゲームかを一言と、流れを一行で置く。初見の人がここで足を止めないように。
-->
<section class="intro">
	<img class="logo" src="/zenkatsu-logo.png" alt={m.zenkatsuTitle()} width="1671" height="941" />
	<p class="tagline">{m.zenkatsuTagline()}</p>
	<p class="lead">{m.zenkatsuGuideSummary({ max: maxCards })}</p>
	<ZenkatsuFlow size="sm" />
</section>

{#if loading}
	<Spinner />
{:else if error}
	<div class="state">{error}</div>
{:else if feed}
	<section class="theme">
		<p class="theme-label">
			{m.zenkatsuThemeLabel()}<span class="theme-date">{feed.theme.themeDate}</span>
		</p>
		<p class="theme-text">
			{i18n.locale === 'ja' ? feed.theme.textJa : feed.theme.textEn}
			<span class="theme-question">{m.zenkatsuThemeQuestion()}</span>
		</p>
		{#if recommendedAttribute}
			<p class="recommended-attribute">
				{m.zenkatsuRecommendedAttribute({ attribute: recommendedAttribute })}
			</p>
		{/if}
	</section>

	<section class="play">
		{#if !$session}
			<p class="note">{m.zenkatsuSignInToPlay()}</p>
		{:else if feed.viewer?.submitted}
			<p class="note">{m.zenkatsuPlayAgainTomorrow()}</p>
		{/if}
		<div class="play-controls">
			{#if $session && !date && !feed.viewer?.submitted && !picking}
				<Button
					variant="primary"
					class="play-button"
					disabled={!canPlay}
					onclick={() => (picking = true)}
				>
					{#if viewerLoading && !feed.viewer}<span class="play-spinner" aria-hidden="true"
							><Spinner inline size="sm" decorative /></span
						>{/if}
					{m.zenkatsuPlay()}
				</Button>
			{/if}
			<Button
				variant="secondary"
				aria-expanded={showGuide}
				aria-haspopup="dialog"
				aria-controls="zenkatsu-guide"
				onclick={() => (showGuide = !showGuide)}>{m.zenkatsuHowToPlay()}</Button
			>
		</div>
		{#if $session && !date}
			{#if viewerLoading && !feed.viewer}
				<p class="play-status" role="status">
					{viewerSlow ? m.zenkatsuViewerSlow() : m.zenkatsuViewerLoading()}
				</p>
				{#if viewerSlow}
					<Button variant="secondary" size="sm" onclick={() => void load(undefined, true)}
						>{m.retry()}</Button
					>
				{/if}
			{:else if viewerFailed}
				<p class="note" role="status">
					{needsAuthorization ? m.zenkatsuAuthorizationNeeded() : m.zenkatsuViewerFailed()}
				</p>
				{#if needsAuthorization}
					<Button variant="secondary" size="sm" onclick={reauthorize} disabled={reauthBusy}
						>{m.zenkatsuReauthorize()}</Button
					>
				{:else}
					<Button variant="secondary" size="sm" onclick={() => void load(undefined, true)}
						>{m.retry()}</Button
					>
				{/if}
			{/if}
		{/if}
		<!-- 開発時のみ。1日1回のロックを外すのではなく、消して出し直す（本物の経路を毎回通す）。 -->
		<ZenkatsuDevReset onReset={() => void load()} />
	</section>

	<section class="record">
		<h2>{m.zenkatsuRecordTitle()}</h2>
		{#if !submissions.length}
			<p class="note">{m.zenkatsuRecordEmpty()}</p>
		{/if}
		<ul class="entries">
			{#each submissions as s (s.uri)}
				<li class="entry">
					<div class="entry-author">
						<AvatarLink actor={s.author} size="small" showName />
					</div>
					<ul class="played">
						{#each s.cards as card (card.volume + ':' + card.id)}
							<li>
								<button type="button" class="card-slot" onclick={() => (opened = card)}>
									<AffirmationCard {card} />
									<span class="visually-hidden">{m.cardOpenDetail()}</span>
								</button>
							</li>
						{/each}
					</ul>
					<ZenkatsuMarks tailwindCount={s.tailwindCount} combos={s.combos} />
					<CardBotReview
						comment={commentOf(s) || m.zenkatsuCommentPending()}
						pending={s.commentPending}
					/>
					<ZenkatsuNote uri={s.uri} cid={s.cid} note={s.note} langs={s.noteLangs} />
					<CardItemReactions uri={s.uri} cid={s.cid} reactions={s.reactions} />
				</li>
			{/each}
		</ul>
		{#if feed.cursor}
			<Button
				variant="secondary"
				class="more"
				disabled={loadingMore}
				onclick={() => ((loadingMore = true), load(feed?.cursor))}>{m.zenkatsuLoadMore()}</Button
			>
		{/if}
		<nav class="days">
			<Button
				variant="ghost"
				size="sm"
				onclick={() => (date = shiftDate(feed?.theme.themeDate ?? '', -1))}
				>‹ {m.zenkatsuPrevDay()}</Button
			>
			{#if date}
				<Button variant="ghost" size="sm" onclick={() => (date = undefined)}
					>{m.zenkatsuNextDay()} ›</Button
				>
			{/if}
		</nav>
	</section>
{/if}

<!-- 提出後の一覧再取得中も、カットインと総評の画面を維持する。 -->
{#if opened}
	<CardDetailDialog initial={opened} onclose={() => (opened = undefined)} />
{/if}
{#if showGuide}
	<ZenkatsuHelp id="zenkatsu-guide" {maxCards} onclose={() => (showGuide = false)} />
{/if}
{#if picking && feed}
	<ZenkatsuPlay
		{hand}
		{maxCards}
		theme={feed.theme}
		onsubmit={submit}
		onclose={() => {
			picking = false;
			/*
			 * 提出直後の再取得は総評の生成より早い。ゲーム側はそれを待ってから閉じるので、
			 * **閉じたときにもう一度引く**。ここを抜かすと記録欄が「考えているよ…」のまま残る。
			 */
			void load(undefined, true);
		}}
	/>
{/if}

<style>
	.state,
	.note {
		padding: 1rem;
		color: var(--text-faint);
		text-align: center;
	}
	.intro {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.45rem;
		padding: 0.5rem 1rem 1.2rem;
		text-align: center;
	}
	/* ロゴは原寸 1671x941。縦幅で効かせて、狭い画面でも溢れないようにする。 */
	.logo {
		inline-size: min(100%, 320px);
		block-size: auto;
	}
	.tagline {
		margin: 0;
		color: var(--accent-strong);
		font-size: 0.8rem;
		font-weight: 800;
		letter-spacing: 0.12em;
	}
	.lead {
		max-inline-size: 34em;
		margin: 0;
		color: var(--text-sub);
		font-size: 0.88rem;
		line-height: 1.8;
	}
	/* お題はこのページの焦点。枠で囲って、周りの説明文から切り離す。 */
	.theme {
		inline-size: min(100%, 560px);
		margin-inline: auto;
		padding: 1.1rem 1.25rem;
		border: 1px solid var(--line);
		border-radius: 16px;
		background: var(--bg-raised);
		text-align: center;
	}
	.theme-label {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.6rem;
		font-size: 0.72rem;
		font-weight: 800;
		letter-spacing: 0.16em;
		color: var(--accent-strong);
	}
	/* どの日を見ているかを必ず出す。前の日を開いたまま今日だと思い込めてしまう。 */
	.theme-date {
		color: var(--text-faint);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.04em;
	}
	.theme-text {
		margin: 0.5rem 0 0;
		font-size: 1.2rem;
		font-weight: 700;
		line-height: 1.6;
		text-wrap: balance;
	}
	/*
	 * 「そんなとき？」はお題の一部。色を変えると別の情報に見えるので、
	 * 行を変えるだけにして地続きに読ませる。
	 */
	.theme-question {
		display: block;
	}
	.recommended-attribute {
		display: inline-block;
		margin-top: 0.8rem;
		padding: 4px 12px;
		border: 1px solid color-mix(in srgb, var(--accent-strong) 40%, transparent);
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent-strong);
		font-size: 0.75rem;
		font-weight: 700;
	}
	.play {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.6rem;
		padding: 1.2rem 1rem;
	}
	.play-controls :global(.play-button) {
		position: relative;
	}
	.play-spinner {
		position: absolute;
		inset-inline-start: 0.8rem;
	}
	.play-status {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.75rem;
		line-height: 1.4;
		text-align: center;
	}
	.play-controls {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.75rem;
		inline-size: min(100%, 420px);
	}
	.play-controls :global(.btn) {
		flex: 1 1 auto;
	}
	.record {
		padding: 0 1rem 2rem;
	}
	.record h2 {
		margin-block: 0.5rem 0.8rem;
		font-size: 0.8rem;
		font-weight: 800;
		letter-spacing: 0.16em;
		color: var(--accent-strong);
	}
	.entries {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.entry {
		padding: 0.9rem 1rem;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: var(--bg-raised);
	}
	.entry-author {
		font-size: 0.85rem;
		font-weight: 700;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin-block-end: 0.4rem;
	}
	.played {
		display: flex;
		gap: 0.4rem;
		margin-block: 0.5rem;
	}
	.played li {
		inline-size: clamp(72px, 22vw, 96px);
	}
	/* 拡大表示のトリガ。カードの寸法は親の li が決めるので、ボタン側は素通しにする。 */
	.card-slot {
		display: block;
		inline-size: 100%;
		padding: 0;
		border: 0;
		border-radius: var(--radius-s);
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
		cursor: pointer;
	}
	:global(.btn.more) {
		display: flex;
		margin: 1rem auto 0;
	}
	.days {
		display: flex;
		gap: 0.6rem;
		margin-block-start: 1.2rem;
	}
	.days :global(.btn) {
		flex: 1;
	}
</style>
