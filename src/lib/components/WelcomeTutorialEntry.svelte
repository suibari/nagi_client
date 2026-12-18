<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import {
		localDay,
		TUTORIAL_TASKS,
		welcomeTutorial,
		type FirstWeekHint,
	} from '$lib/onboarding/tutorial.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { startVisiblePolling } from '$lib/polling';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import { preferencesReady } from '$lib/preferences/sync.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * フィードの上の控えめな入口。初週の案内（PROFILE-21）がある日はその案内を、
	 * 無い日は、済むまでチュートリアルを開き直せる入口を出す。枠は1つだけ。
	 */
	const done = $derived(welcomeTutorial.done.length);
	const total = TUTORIAL_TASKS.length;
	const hint = $derived($session ? welcomeTutorial.hint : undefined);

	const hints: Record<FirstWeekHint, { icon: string; title: () => string; body: () => string }> = {
		trilines: {
			icon: 'edit',
			title: m.firstWeekTrilinesTitle,
			body: m.firstWeekTrilinesBody,
		},
		mood: { icon: 'chart', title: m.firstWeekMoodTitle, body: m.firstWeekMoodBody },
		tabs: { icon: 'bluesky', title: m.firstWeekTabsTitle, body: m.firstWeekTabsBody },
		zenkatsu: { icon: 'cards', title: m.firstWeekZenkatsuTitle, body: m.firstWeekZenkatsuBody },
	};

	// タブカスタムの案内は、同期したタブ構成でBlueskyのタブの有無を見てから出す。
	$effect(() => {
		const did = $session?.did;
		if (!did) return;
		void preferencesReady().then(() => {
			if ($session?.did === did) welcomeTutorial.tabsKnown = true;
		});
	});

	// 開きっぱなしで日付をまたいでも、その日の案内に替える。
	onMount(() =>
		startVisiblePolling(() => (welcomeTutorial.today = localDay()), 5 * 60_000, {
			onReturn: true,
		}),
	);

	function useHint(value: FirstWeekHint) {
		welcomeTutorial.markHintUsed(value);
		if (value === 'trilines') composerHost.showDiary();
		else if (value === 'mood') void goto('/diary');
		else if (value === 'tabs') void goto('/settings/feed-tabs?returnTo=/');
		// /cards の既定のタブがゼンカツ！の本編。
		else void goto('/cards');
	}
</script>

{#if hint}
	{@const item = hints[hint]}
	<div class="entry">
		<button type="button" class="open" onclick={() => useHint(hint)}>
			<span class="icon" aria-hidden="true"><Icon name={item.icon} size={18} /></span>
			<span class="text">
				<span class="label">{item.title()}</span>
				<span class="body">{item.body()}</span>
			</span>
			<span class="chevron" aria-hidden="true"><Icon name="chevron" size={16} /></span>
		</button>
		<button
			type="button"
			class="dismiss"
			aria-label={m.firstWeekHintClose()}
			title={m.firstWeekHintClose()}
			onclick={() => welcomeTutorial.closeHintToday()}
		>
			<Icon name="close" size={16} />
		</button>
	</div>
{:else if $session && welcomeTutorial.showEntry}
	<div class="entry">
		<button
			type="button"
			class="open"
			aria-label={m.tutorialOpen()}
			onclick={() => welcomeTutorial.show()}
		>
			<span class="icon" aria-hidden="true"><Icon name="sprout" size={18} /></span>
			<span class="label">{m.tutorialTitle()}</span>
			<span class="progress" aria-hidden="true">
				{#each TUTORIAL_TASKS as task (task)}
					<span class:filled={welcomeTutorial.done.includes(task)}></span>
				{/each}
			</span>
			<span class="count" aria-label={m.tutorialProgressAria({ done, total })}>{done}/{total}</span>
		</button>
		<button
			type="button"
			class="dismiss"
			aria-label={m.tutorialDismiss()}
			title={m.tutorialDismiss()}
			onclick={() => welcomeTutorial.dismiss()}
		>
			<Icon name="close" size={16} />
		</button>
	</div>
{/if}

<style>
	.entry {
		display: flex;
		align-items: center;
		gap: 4px;
		margin: 0 16px 12px;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--bg-raised);
	}
	.open {
		display: flex;
		flex: 1 1 auto;
		align-items: center;
		gap: 10px;
		min-inline-size: 0;
		min-block-size: 44px;
		padding: 0 8px 0 12px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		font-weight: 700;
		text-align: start;
		cursor: pointer;
		transition: background-color 0.14s ease;
	}
	.open:hover {
		background: var(--bg);
	}
	.icon {
		display: inline-flex;
		color: var(--accent-strong);
	}
	.label {
		flex: 1 1 auto;
		min-inline-size: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.text {
		display: grid;
		flex: 1 1 auto;
		gap: 2px;
		min-inline-size: 0;
		padding-block: 6px;
	}
	.text .label {
		white-space: normal;
	}
	.body {
		color: var(--text-faint);
		font-size: 0.78rem;
		font-weight: 400;
		line-height: 1.5;
	}
	.chevron {
		display: inline-flex;
		flex: 0 0 auto;
		color: var(--text-faint);
	}
	.progress {
		display: grid;
		grid-template-columns: repeat(3, 20px);
		gap: 4px;
	}
	.progress span {
		block-size: 4px;
		border-radius: 2px;
		background: var(--line);
	}
	.progress span.filled {
		background: var(--accent-strong);
	}
	/* 狭い画面ではタイトルを優先し、進捗は数字だけにする。 */
	@media (max-width: 480px) {
		.progress {
			display: none;
		}
	}
	.count {
		color: var(--text-faint);
		font-size: 0.78rem;
		font-variant-numeric: tabular-nums;
	}
	.dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		inline-size: 44px;
		block-size: 44px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--text-faint);
		cursor: pointer;
	}
	.dismiss:hover {
		background: var(--bg);
		color: var(--text);
	}
	.open:focus-visible,
	.dismiss:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
