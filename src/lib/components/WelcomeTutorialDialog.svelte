<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import {
		TUTORIAL_TASKS,
		welcomeTutorial,
		type TutorialTask,
	} from '$lib/onboarding/tutorial.svelte';
	import { anniversaryCardReward } from '$lib/cards/anniversary-reward.svelte';
	import { cardCollections } from '$lib/cards/collection.svelte';
	import { drawTodayCard } from '$lib/cards/draw-today';
	import { preloadCardPack } from '$lib/cards/pack-assets';
	import type { DrawCardResult } from '$lib/api/types';
	import { session } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import Confetti from './Confetti.svelte';
	import Icon from './shell/Icon.svelte';

	const id = 'welcome-tutorial';
	let dialog: HTMLDialogElement;
	let heading: HTMLHeadingElement;

	let {
		ondrawn,
	}: {
		/** カードを引けたら、ホストがカードを見せる（モーダルはその間隠れる）。 */
		ondrawn: (result: DrawCardResult, milestone: number | undefined) => void;
	} = $props();

	// 書かなくてよいものから並べる（PROFILE-03）。
	const items: { task: TutorialTask; icon: string; title: () => string; body: () => string }[] = [
		{
			task: 'reaction',
			icon: 'emoji',
			title: m.tutorialReactionTitle,
			body: m.tutorialReactionBody,
		},
		{ task: 'card', icon: 'cards', title: m.tutorialCardTitle, body: m.tutorialCardBody },
		{ task: 'post', icon: 'send', title: m.tutorialPostTitle, body: m.tutorialPostBody },
	];
	let drawing = $state(false);
	/** 今日はもう引いたか。状態を読めていないうちは「引く」と示す。 */
	const drawnToday = $derived(
		Boolean(cardCollections.selfDrawStatus) && !cardCollections.canDrawMyNagi,
	);
	let drawError = $state('');
	const done = $derived(welcomeTutorial.done);
	const total = TUTORIAL_TASKS.length;
	/** 記録の無い人が設定から開いたときは、進み具合を出さない（PROFILE-03）。 */
	const tracked = $derived(Boolean(welcomeTutorial.saved));

	onMount(() => {
		if (!welcomeTutorial.done.includes('card')) preloadCardPack();
		const previousFocus = document.activeElement;
		dialog.showModal();
		// 開いた瞬間に1行目へフォーカス枠が出ないよう、読み始めは見出しから。
		heading?.focus({ preventScroll: true });
		const previous = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		return () => {
			dialog.close();
			document.documentElement.style.overflow = previous;
			queueMicrotask(() => {
				if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
					previousFocus.focus({ preventScroll: true });
			});
		};
	});

	function close() {
		welcomeTutorial.close();
	}

	/** ページを移らずに、その場で今日のカードを引く。 */
	async function drawCardHere() {
		const did = $session?.did;
		if (!did || drawing) return;
		// 記念日があるときは /cards と同じく、抽選より先に受け取らせる。モーダルは AnniversaryCardHost が出す。
		const anniversary = cardCollections.pendingAnniversary;
		if (anniversary.length) {
			close();
			welcomeTutorial.markDone('card');
			void anniversaryCardReward.claim(
				did,
				anniversary
					.map((a) => a.slot)
					.sort((a, b) => a - b)
					.join(','),
			);
			return;
		}
		drawing = true;
		drawError = '';
		try {
			const { result, milestone } = await drawTodayCard(did);
			ondrawn(result, milestone);
		} catch (error) {
			drawError = error instanceof Error ? error.message : m.cardDrawFailed();
		} finally {
			drawing = false;
		}
	}

	function run(task: TutorialTask) {
		if (task === 'card') {
			void drawCardHere();
			return;
		}
		close();
		if (task === 'post') composerHost.show();
		else if (page.url.pathname !== '/') void goto('/');
	}
</script>

<dialog
	bind:this={dialog}
	{id}
	class="tutorial"
	aria-labelledby={`${id}-title`}
	oncancel={(event) => {
		event.preventDefault();
		close();
	}}
	onclick={(event) => {
		if (event.target === dialog) close();
	}}
>
	{#if welcomeTutorial.celebrating}<Confetti level="milestone" fullscreen />{/if}
	<header>
		<h2 id={`${id}-title`} bind:this={heading} tabindex="-1">
			<span class="title-icon" aria-hidden="true"><Icon name="sprout" size={18} /></span>
			{m.tutorialTitle()}
		</h2>
		{#if tracked}<span
				class="count"
				aria-label={m.tutorialProgressAria({ done: done.length, total })}
				>{done.length}/{total}</span
			>{/if}
	</header>
	<p class="lead">{welcomeTutorial.complete ? m.tutorialLeadDone() : m.tutorialLead()}</p>
	{#if tracked}
		<div class="progress" aria-hidden="true">
			{#each TUTORIAL_TASKS as task (task)}
				<span class:filled={done.includes(task)}></span>
			{/each}
		</div>
	{/if}
	<ul class="tasks">
		{#each items as item (item.task)}
			{@const finished = done.includes(item.task)}
			<li>
				<button
					type="button"
					class="task"
					class:finished
					aria-busy={item.task === 'card' && drawing}
					disabled={item.task === 'card' && drawing}
					onclick={() => run(item.task)}
				>
					<span class="task-icon" aria-hidden="true">
						<Icon name={finished ? 'checkCircle' : item.icon} size={18} />
					</span>
					<span class="task-text">
						<span class="task-title">
							{item.title()}
							{#if finished}<span class="visually-hidden">（{m.tutorialDoneAria()}）</span>{/if}
						</span>
						<span class="task-body">{item.body()}</span>
						{#if item.task === 'card' && drawError}
							<span class="task-error" role="alert">{drawError}</span>
						{/if}
					</span>
					{#if item.task === 'card'}
						<span class="task-action" aria-hidden="true">
							{drawing
								? m.tutorialCardDrawing()
								: drawnToday
									? m.tutorialCardSee()
									: m.tutorialCardDraw()}
						</span>
					{/if}
					{#if !finished && item.task !== 'card'}
						<span class="task-chevron" aria-hidden="true"><Icon name="chevron" size={16} /></span>
					{/if}
				</button>
			</li>
		{/each}
	</ul>
	<footer>
		<div class="notes">
			<p class="profile-note">
				{m.tutorialScopeNote()}
				<a href="/settings/crosspost" onclick={close}>{m.tutorialScopeLink()}</a>
			</p>
			<p class="profile-note">
				{m.tutorialFollowsNote()}
				<a href="/settings/bluesky-bridge?follows=1" onclick={close}>{m.tutorialFollowsLink()}</a>
			</p>
			{#if tracked}
				<p class="profile-note">
					{m.tutorialProfileNote()}
					<a href="/settings/profile" onclick={close}>{m.tutorialProfileLink()}</a>
				</p>
			{/if}
		</div>
		<button type="button" class="close" onclick={close}>{m.close()}</button>
	</footer>
</dialog>

<style>
	.tutorial {
		width: min(560px, calc(100vw - 32px));
		max-width: none;
		max-height: calc(100dvh - 32px);
		margin: auto;
		padding: 20px;
		border: 1px solid var(--line);
		border-radius: 20px;
		background: var(--bg-raised);
		color: var(--text);
		overscroll-behavior: contain;
	}
	.tutorial::backdrop {
		background: rgb(0 0 0 / 0.6);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	h2 {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-size: 1.05rem;
		font-weight: 700;
	}
	h2:focus {
		outline: none;
	}
	.title-icon {
		display: inline-flex;
		color: var(--accent-strong);
	}
	.count {
		flex: 0 0 auto;
		color: var(--text-faint);
		font-size: 0.78rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.lead {
		margin: 8px 0 0;
		color: var(--text-sub);
		font-size: 0.88rem;
		line-height: 1.7;
	}
	.progress {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 4px;
		margin-block: 12px 12px;
	}
	.progress span {
		block-size: 4px;
		border-radius: 2px;
		background: var(--line);
		transition: background-color 0.3s ease;
	}
	.progress span.filled {
		background: var(--accent-strong);
	}
	.tasks {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.task {
		display: flex;
		align-items: center;
		gap: 12px;
		inline-size: 100%;
		min-block-size: 64px;
		padding: 12px;
		border: 0;
		border-radius: 12px;
		background: transparent;
		color: var(--text);
		font: inherit;
		text-align: start;
		cursor: pointer;
		transition: background-color 0.14s ease;
	}
	.task:hover {
		background: var(--bg);
	}
	.task:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.task.finished {
		background: var(--bg);
	}
	.task-icon {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--text-sub);
	}
	.task.finished .task-icon {
		color: var(--accent-strong);
	}
	.task-text {
		display: grid;
		flex: 1 1 auto;
		gap: 2px;
		min-inline-size: 0;
	}
	.task-title {
		font-size: 0.95rem;
		font-weight: 700;
	}
	.task-body {
		color: var(--text-faint);
		font-size: 0.8rem;
		line-height: 1.6;
	}
	.task:disabled {
		cursor: progress;
	}
	.task-error {
		color: var(--danger);
		font-size: 0.78rem;
	}
	.task-action {
		flex: 0 0 auto;
		padding: 6px 12px;
		border-radius: 999px;
		background: var(--accent-strong);
		color: var(--text-on-accent);
		font-size: 0.8rem;
		font-weight: 700;
		white-space: nowrap;
	}
	.task.finished .task-action {
		border: 1px solid var(--line);
		background: var(--bg-raised);
		color: var(--text-sub);
	}
	.task-chevron {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--text-faint);
	}
	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-block-start: 12px;
		padding-block-start: 12px;
		border-block-start: 1px solid var(--line);
	}
	.notes {
		display: grid;
		gap: 4px;
	}
	.profile-note {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.78rem;
		line-height: 1.6;
	}
	.profile-note a {
		color: var(--text-sub);
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.close {
		flex: 0 0 auto;
		min-block-size: 40px;
		padding: 0 16px;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 0.85rem;
		font-weight: 700;
	}
	.close:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	@media (prefers-reduced-motion: reduce) {
		.task,
		.progress span {
			transition: none;
		}
	}
</style>
