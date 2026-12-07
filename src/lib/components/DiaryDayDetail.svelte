<script lang="ts">
	import '@fontsource/klee-one/400.css';
	import type { ActorView, DiaryView } from '$lib/api/types';
	import type { PageDirection } from '$lib/diary/pages';
	import { i18n, m, dateLocale } from '$lib/i18n/i18n.svelte';
	import { tick } from 'svelte';
	import AvatarLink from './AvatarLink.svelte';
	import TranslateToggle from './TranslateToggle.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * 日記1日ぶんの見出し（日付・称号・関わった人）と、botたんの日記のノート（DIARY-08）。
	 * summary はホバー中の日も含めた見出し用、entry は選択中の日でノートに出す。
	 * onflip を渡したときだけ、ページめくりの操作を出す。
	 */
	let {
		summary,
		entry,
		botActor,
		showDate = true,
		showTitle = true,
		canPrev = false,
		canNext = false,
		onflip,
	}: {
		summary?: DiaryView;
		entry?: DiaryView;
		botActor?: ActorView;
		/** 月間アクティビティでは日付を感情グラフの見出しに任せるので出さない。 */
		showDate?: boolean;
		/** ノートに称号を載せる画面では見出し側に出さない。 */
		showTitle?: boolean;
		canPrev?: boolean;
		canNext?: boolean;
		onflip?: (direction: PageDirection) => void;
	} = $props();

	const longDate = (date: string) =>
		new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), {
			year: 'numeric',
			month: 'long',
			day: 'numeric',
		});
	const weekday = (date: string) =>
		new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: 'long' });
	const entryTitle = (value: DiaryView) =>
		i18n.locale === 'ja' ? (value.titleJa ?? value.titleEn) : (value.titleEn ?? value.titleJa);
	const actorName = (actor: ActorView) => actor.displayName ?? actor.handle;
	const summaryTitle = $derived(summary && showTitle ? entryTitle(summary) : undefined);

	let pageElement = $state<HTMLElement>();
	let turn = $state<'prev' | 'next' | undefined>();
	/** めくった結果のページが届いたら先頭を見せる。範囲外の取得を待つ間も保つ。 */
	let flipPending = false;

	function flip(direction: PageDirection) {
		if (!onflip || (direction < 0 ? !canPrev : !canNext)) return;
		flipPending = true;
		turn = direction < 0 ? 'prev' : 'next';
		onflip(direction);
	}

	$effect(() => {
		if (!entry?.uri || !flipPending) return;
		flipPending = false;
		void tick().then(() => {
			const element = pageElement;
			if (!element) return;
			// ページは本文に合わせて伸びるので、末尾で次へ進んでも途中から読み始めないようにする。
			if (element.getBoundingClientRect().top < 0) {
				const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
				element.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
			}
		});
	});

	function onkeydown(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		const target = event.target;
		if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable]'))
			return;
		if (event.key === 'ArrowLeft') flip(-1);
		else if (event.key === 'ArrowRight') flip(1);
		else return;
		event.preventDefault();
	}

	let touchStart: { x: number; y: number } | undefined;
	function ontouchstart(event: TouchEvent) {
		const touch = event.touches[0];
		touchStart = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : undefined;
	}
	function ontouchend(event: TouchEvent) {
		if (!touchStart) return;
		const touch = event.changedTouches[0];
		const dx = touch.clientX - touchStart.x;
		const dy = touch.clientY - touchStart.y;
		touchStart = undefined;
		// 縦スクロールの途中で横にぶれただけのときはめくらない。
		if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
		flip(dx < 0 ? 1 : -1);
	}
</script>

{#if summary && (showDate || summaryTitle || summary.involvedActors?.length)}
	<article class="diary-day-detail" class:compact={!showDate} aria-live="polite">
		<div>
			{#if showDate}<h3>{longDate(summary.date)}</h3>{/if}
			{#if summaryTitle}
				<p class="diary-title">{m.diaryTitleLabel({ title: summaryTitle })}</p>
			{/if}
		</div>
		{#if summary.involvedActors?.length}
			<div class="diary-connections">
				<span>{m.diaryInvolvedPeople()}</span>
				<div class="reaction-actors" role="group" aria-label={m.diaryInvolvedPeople()}>
					{#each summary.involvedActors as actor (actor.did)}
						<AvatarLink
							{actor}
							size="small"
							className="reaction-avatar"
							ariaLabel={m.viewProfileOfAria({ name: actorName(actor) })}
							title={actorName(actor)}
						/>
					{/each}
					{#if summary.involvedActorsHasMore}
						<span class="reaction-more" aria-label={m.diaryMoreConnectionsAria()}>…</span>
					{/if}
				</div>
			</div>
		{/if}
	</article>
{/if}

{#if entry}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="notebook" {onkeydown}>
		{#if onflip}
			<button
				type="button"
				class="page-turn"
				aria-label={m.diaryPagePrev()}
				title={m.diaryPagePrev()}
				disabled={!canPrev}
				onclick={() => flip(-1)}
			>
				<span class="flip-icon"><Icon name="chevron" size={18} /></span>
			</button>
		{/if}
		{#key entry.uri}
			<article
				class="page"
				class:turn-prev={turn === 'prev'}
				class:turn-next={turn === 'next'}
				bind:this={pageElement}
				lang={entry.langs?.[0]}
				ontouchstart={onflip ? ontouchstart : undefined}
				ontouchend={onflip ? ontouchend : undefined}
				onanimationend={() => (turn = undefined)}
			>
				<header class="page-head">
					<h3>{longDate(entry.date)}</h3>
					<span class="weekday">{weekday(entry.date)}</span>
				</header>
				<p class="page-title">
					{#if entryTitle(entry)}<span>{m.diaryTitleLabel({ title: entryTitle(entry)! })}</span
						>{/if}
				</p>
				<div class="page-body">
					<TranslateToggle uri={entry.uri} cid={entry.cid} text={entry.text} langs={entry.langs} />
				</div>
				<p class="signature">{botActor?.displayName ?? m.botBadge()}</p>
			</article>
		{/key}
		{#if onflip}
			<button
				type="button"
				class="page-turn"
				aria-label={m.diaryPageNext()}
				title={m.diaryPageNext()}
				disabled={!canNext}
				onclick={() => flip(1)}
			>
				<Icon name="chevron" size={18} />
			</button>
		{/if}
	</div>
{/if}

<style>
	.diary-day-detail {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 10px;
		padding: 12px;
		border-radius: var(--radius-m);
		background: var(--surface-soft);
		min-block-size: 62px;
	}
	.diary-day-detail.compact {
		min-block-size: 0;
		padding: 0;
		background: none;
	}
	.diary-day-detail.compact .diary-title {
		margin-top: 0;
	}
	.diary-day-detail h3 {
		font-size: 12px;
		font-weight: 800;
		color: var(--text-strong);
	}
	.diary-title {
		display: inline-block;
		max-inline-size: 100%;
		margin-top: 6px;
		border-radius: var(--radius-pill);
		background: var(--badge-title-bg);
		color: var(--badge-title-fg);
		padding: 3px 10px;
		font-size: 11px;
		font-weight: 800;
		overflow-wrap: anywhere;
	}
	.diary-connections {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
		min-inline-size: 0;
		font-size: 11px;
		font-weight: 700;
		color: var(--text-muted);
	}
	.diary-connections :global(.reaction-actors) {
		flex-wrap: wrap;
		max-inline-size: 100%;
	}

	.notebook {
		display: flex;
		align-items: stretch;
		gap: 4px;
		min-inline-size: 0;
		perspective: 1400px;
	}
	.page-turn {
		flex: 0 0 32px;
		display: grid;
		place-items: center;
		border: 0;
		border-radius: var(--radius-m);
		background: none;
		color: var(--text-muted);
		cursor: pointer;
	}
	.page-turn:hover:not(:disabled) {
		background: var(--surface-soft);
		color: var(--text-strong);
	}
	.page-turn:disabled {
		opacity: 0.25;
		cursor: default;
	}
	.flip-icon {
		display: inline-flex;
		transform: scaleX(-1);
	}

	/*
		紙はテーマに関わらず明るくする（素材が白い紙に載せる前提の淡い色で、暗い紙では濁る）。
		中の本文部品が読むテーマ変数も、紙の色に合わせてここで置き換える。
	*/
	.page {
		--paper: #fffdf7;
		--rule: #cfe0ef;
		--margin-rule: #f2b8b8;
		--ink: #2d3540;
		--ink-soft: #6b7684;
		--line-step: 30px;
		--text: var(--ink);
		--text-strong: var(--ink);
		--text-muted: var(--ink-soft);
		--text-faint: var(--ink-soft);
		--accent-strong: #007b7e;
		--markdown-font-size: 15px;
		--markdown-line-height: 2;
		position: relative;
		flex: 1 1 auto;
		min-inline-size: 0;
		padding: 22px 20px 22px 48px;
		border-radius: 4px 12px 12px 4px;
		background-color: var(--paper);
		background-image:
			linear-gradient(
				to right,
				transparent 34px,
				var(--margin-rule) 34px,
				var(--margin-rule) 35px,
				transparent 35px
			),
			repeating-linear-gradient(
				to bottom,
				transparent 0 calc(var(--line-step) - 1px),
				var(--rule) calc(var(--line-step) - 1px) var(--line-step)
			);
		background-position:
			0 0,
			0 22px;
		box-shadow:
			0 1px 2px rgb(0 0 0 / 8%),
			0 6px 18px rgb(0 0 0 / 8%),
			inset 10px 0 12px -10px rgb(0 0 0 / 18%);
		color: var(--ink);
		font-family: 'Klee One', var(--font-sans, sans-serif);
		font-size: 15px;
		line-height: var(--line-step);
		overflow: hidden;
		transform-origin: left center;
	}
	.page::before {
		content: '';
		position: absolute;
		inset: 0;
		background: url('/diary/bot-tan-notebook.webp') no-repeat center 70% / min(78%, 520px) auto;
		opacity: 0.55;
		pointer-events: none;
	}
	.page > * {
		position: relative;
	}
	:global(:root[data-theme='dark']) .page {
		--paper: #ece6d8;
		--rule: #c4cfd8;
		--margin-rule: #d9a3a3;
		--ink: #2b3038;
		--ink-soft: #6a6f78;
		box-shadow:
			0 8px 24px rgb(0 0 0 / 50%),
			inset 10px 0 12px -10px rgb(0 0 0 / 25%);
	}
	@media (prefers-color-scheme: dark) {
		:global(:root:not([data-theme])) .page {
			--paper: #ece6d8;
			--rule: #c4cfd8;
			--margin-rule: #d9a3a3;
			--ink: #2b3038;
			--ink-soft: #6a6f78;
			box-shadow:
				0 8px 24px rgb(0 0 0 / 50%),
				inset 10px 0 12px -10px rgb(0 0 0 / 25%);
		}
	}
	.page-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 8px;
	}
	.page-head h3 {
		font-size: 16px;
		font-weight: 400;
		line-height: var(--line-step);
	}
	.weekday {
		font-size: 13px;
		color: var(--ink-soft);
	}
	.page-title {
		block-size: var(--line-step);
		display: flex;
		align-items: center;
		min-inline-size: 0;
	}
	.page-title span {
		max-inline-size: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		border-radius: var(--radius-pill);
		background: #e3f1ff;
		color: #2a5a8a;
		padding: 0 10px;
		font-size: 12px;
		line-height: 22px;
	}
	.page-body :global(.post-text) {
		font-family: inherit;
	}
	.signature {
		margin-top: var(--line-step);
		text-align: end;
		color: var(--ink-soft);
	}
	.turn-next {
		animation: turn-next 0.32s ease-in;
	}
	.turn-prev {
		animation: turn-prev 0.32s ease-in;
	}
	@keyframes turn-next {
		50% {
			transform: rotateY(-12deg);
			opacity: 0.5;
		}
	}
	@keyframes turn-prev {
		50% {
			transform: rotateY(12deg);
			opacity: 0.5;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.turn-next,
		.turn-prev {
			animation: none;
		}
	}
	@media (max-width: 480px) {
		.notebook {
			gap: 0;
		}
		.page-turn {
			flex-basis: 24px;
		}
		.page {
			padding: 18px 14px 18px 36px;
			background-image:
				linear-gradient(
					to right,
					transparent 24px,
					var(--margin-rule) 24px,
					var(--margin-rule) 25px,
					transparent 25px
				),
				repeating-linear-gradient(
					to bottom,
					transparent 0 calc(var(--line-step) - 1px),
					var(--rule) calc(var(--line-step) - 1px) var(--line-step)
				);
			background-position:
				0 0,
				0 18px;
		}
	}
</style>
