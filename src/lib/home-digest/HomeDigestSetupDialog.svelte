<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { NotificationPreferences } from '$lib/api/types';
	import Icon from '$lib/components/shell/Icon.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { feedTabs } from '$lib/feed-tabs/feed-tabs.svelte';
	import { tabIdentity } from '$lib/feed-tabs/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { enablePush, isPushSupported, pushState } from '$lib/notifications/push.svelte';
	import { withNotificationCategory } from '$lib/notifications/preferences';
	import { session } from '$lib/oauth/session.svelte';
	import { adoptFeatureSwitches } from '$lib/preferences/feature-switches';
	import { hasOthersInHome } from '$lib/private-list/guide.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';

	/** おるすばんbotたんの準備（PROFILE-27 / PROFILE-28）。 */
	let { onclose }: { onclose: () => void } = $props();

	const id = 'home-digest-setup';
	let dialog: HTMLDialogElement;
	let heading: HTMLHeadingElement;

	let loading = $state(true);
	let loadFailed = $state(false);
	let digestOn = $state(false);
	let notificationPreferences = $state<NotificationPreferences>({});
	let busy = $state<'digest' | 'push-on' | 'push-off'>();
	let error = $state('');
	/** 「受け取る」を選んだが、この端末に登録できなかった（PROFILE-28）。 */
	let pushNotRegistered = $state(false);

	const did = $derived($session?.did);
	const followsDone = $derived(
		Boolean(did) && privateList.loaded && hasOthersInHome(privateList.members, did!),
	);
	const homeTabDone = $derived(feedTabs.tabs.some((tab) => tabIdentity(tab) === 'list:home'));
	const pushChoice = $derived(notificationPreferences.homeDigest);
	const pushDone = $derived(Boolean(pushChoice));
	const pushOn = $derived(Boolean(pushChoice && (pushChoice.list || pushChoice.push)));
	const doneCount = $derived([followsDone, homeTabDone, digestOn, pushDone].filter(Boolean).length);
	const complete = $derived(!loading && !loadFailed && doneCount === 4);

	onMount(() => {
		const previousFocus = document.activeElement;
		dialog.showModal();
		heading?.focus({ preventScroll: true });
		const previous = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		void load();
		return () => {
			dialog.close();
			document.documentElement.style.overflow = previous;
			queueMicrotask(() => {
				if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
					previousFocus.focus({ preventScroll: true });
			});
		};
	});

	async function load() {
		loading = true;
		loadFailed = false;
		try {
			const [view] = await Promise.all([
				getPreferences(),
				privateList.loaded ? Promise.resolve() : privateList.load(),
			]);
			adoptFeatureSwitches(view);
			digestOn = view.featureSwitches?.homeDigest !== false;
			notificationPreferences = view.notificationPreferences ?? {};
		} catch (caught) {
			console.error('[home-digest-setup] load failed', caught);
			loadFailed = true;
		} finally {
			loading = false;
		}
	}

	function openFollows() {
		onclose();
		void goto('/settings/bluesky-bridge?follows=1');
	}

	function addHomeTab() {
		if (homeTabDone) return;
		feedTabs.replace([{ id: 'home', kind: 'list', source: 'home' }, ...feedTabs.tabs]);
	}

	async function turnOnDigest() {
		if (digestOn || busy) return;
		busy = 'digest';
		error = '';
		try {
			const view = await putPreferences({ featureSwitches: { homeDigest: true } });
			adoptFeatureSwitches(view);
			digestOn = view.featureSwitches?.homeDigest !== false;
		} catch (caught) {
			console.error('[home-digest-setup] switch failed', caught);
			error = m.homeDigestSetupSaveFailed();
		} finally {
			busy = undefined;
		}
	}

	async function choosePush(enabled: boolean) {
		if (busy) return;
		busy = enabled ? 'push-on' : 'push-off';
		error = '';
		pushNotRegistered = false;
		try {
			// 登録できなくても選択は保存する（PROFILE-28）。許可のダイアログは押した直後に出す。
			if (enabled && !pushState.registered)
				pushNotRegistered = !(isPushSupported() && (await enablePush()));
			const next = withNotificationCategory(notificationPreferences, 'homeDigest', enabled);
			const view = await putPreferences({
				notificationPreferences: next,
				notificationPreferencesUpdatedAt: new Date().toISOString(),
			});
			notificationPreferences = view.notificationPreferences ?? next;
		} catch (caught) {
			console.error('[home-digest-setup] push choice failed', caught);
			error = m.homeDigestSetupSaveFailed();
		} finally {
			busy = undefined;
		}
	}
</script>

<dialog
	bind:this={dialog}
	{id}
	class="setup"
	aria-labelledby={`${id}-title`}
	aria-busy={loading}
	oncancel={(event) => {
		event.preventDefault();
		onclose();
	}}
	onclick={(event) => {
		if (event.target === dialog) onclose();
	}}
>
	<header>
		<h2 id={`${id}-title`} bind:this={heading} tabindex="-1">
			<span class="title-icon" aria-hidden="true"><Icon name="home" size={18} /></span>
			{m.homeDigestSetupTitle()}
		</h2>
		{#if !loading && !loadFailed}
			<span class="count" aria-label={m.tutorialProgressAria({ done: doneCount, total: 4 })}
				>{doneCount}/4</span
			>
		{/if}
	</header>
	<p class="lead">{complete ? m.homeDigestSetupLeadDone() : m.homeDigestSetupLead()}</p>

	{#if loading}
		<div class="loading"><Spinner /></div>
	{:else if loadFailed}
		<p class="error" role="alert">{m.homeDigestSetupLoadFailed()}</p>
		<button type="button" class="pill" onclick={load}>{m.retry()}</button>
	{:else}
		<ul class="tasks">
			<li class="task" class:finished={followsDone}>
				<span class="task-icon" aria-hidden="true">
					<Icon name={followsDone ? 'checkCircle' : 'bluesky'} size={18} />
				</span>
				<span class="task-text">
					<span class="task-title">
						{m.homeDigestSetupFollowsTitle()}
						{#if followsDone}<span class="visually-hidden">（{m.tutorialDoneAria()}）</span>{/if}
					</span>
					<span class="task-body">{m.homeDigestSetupFollowsBody()}</span>
				</span>
				<button type="button" class="pill" class:quiet={followsDone} onclick={openFollows}>
					{followsDone ? m.homeDigestSetupFollowsMore() : m.homeDigestSetupFollowsAction()}
				</button>
			</li>
			<li class="task" class:finished={homeTabDone}>
				<span class="task-icon" aria-hidden="true">
					<Icon name={homeTabDone ? 'checkCircle' : 'apps'} size={18} />
				</span>
				<span class="task-text">
					<span class="task-title">
						{m.homeDigestSetupTabTitle()}
						{#if homeTabDone}<span class="visually-hidden">（{m.tutorialDoneAria()}）</span>{/if}
					</span>
					<span class="task-body">{m.homeDigestSetupTabBody()}</span>
				</span>
				{#if !homeTabDone}
					<button type="button" class="pill" onclick={addHomeTab}>
						{m.homeDigestSetupTabAction()}
					</button>
				{/if}
			</li>
			<li class="task" class:finished={digestOn}>
				<span class="task-icon" aria-hidden="true">
					<Icon name={digestOn ? 'checkCircle' : 'sprout'} size={18} />
				</span>
				<span class="task-text">
					<span class="task-title">
						{m.homeDigestSetupDigestTitle()}
						{#if digestOn}<span class="visually-hidden">（{m.tutorialDoneAria()}）</span>{/if}
					</span>
					<span class="task-body">{m.homeDigestSetupDigestBody()}</span>
				</span>
				{#if !digestOn}
					<button
						type="button"
						class="pill"
						aria-busy={busy === 'digest'}
						disabled={Boolean(busy)}
						onclick={turnOnDigest}
					>
						{#if busy === 'digest'}<Spinner size="sm" inline decorative />{/if}
						{m.homeDigestSetupDigestAction()}
					</button>
				{/if}
			</li>
			<li class="task push" class:finished={pushDone}>
				<span class="task-icon" aria-hidden="true">
					<Icon name={pushDone ? 'checkCircle' : 'bell'} size={18} />
				</span>
				<span class="task-text">
					<span class="task-title">
						{m.homeDigestSetupPushTitle()}
						{#if pushDone}<span class="visually-hidden">（{m.tutorialDoneAria()}）</span>{/if}
					</span>
					<span class="task-body">{m.homeDigestSetupPushBody()}</span>
					{#if pushNotRegistered}
						<span class="task-note" role="status">{m.homeDigestSetupPushNotRegistered()}</span>
					{/if}
				</span>
				<span class="choice" role="group" aria-label={m.homeDigestSetupPushTitle()}>
					<button
						type="button"
						class="option"
						aria-pressed={pushDone && pushOn}
						disabled={Boolean(busy)}
						onclick={() => choosePush(true)}
					>
						{#if busy === 'push-on'}<Spinner size="sm" inline decorative />{/if}
						{m.homeDigestSetupPushOn()}
					</button>
					<button
						type="button"
						class="option"
						aria-pressed={pushDone && !pushOn}
						disabled={Boolean(busy)}
						onclick={() => choosePush(false)}
					>
						{#if busy === 'push-off'}<Spinner size="sm" inline decorative />{/if}
						{m.homeDigestSetupPushOff()}
					</button>
				</span>
			</li>
		</ul>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
	{/if}

	<footer>
		<p class="note">
			{m.homeDigestSetupNote()}
			<a href="/settings/bot-automation" onclick={onclose}>{m.homeDigestSetupNoteLink()}</a>
		</p>
		<button type="button" class="close" onclick={onclose}>{m.close()}</button>
	</footer>
</dialog>

<style>
	.setup {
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
	.setup::backdrop {
		background: var(--scrim);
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
		margin: 8px 0 12px;
		color: var(--text-sub);
		font-size: 0.88rem;
		line-height: 1.7;
	}
	.loading {
		display: grid;
		place-items: center;
		min-block-size: 160px;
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
		min-block-size: 64px;
		padding: 12px;
		border-radius: 12px;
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
	.task-note {
		color: var(--text-sub);
		font-size: 0.78rem;
		line-height: 1.6;
	}
	.pill,
	.option {
		display: inline-flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 6px;
		min-block-size: 36px;
		padding: 0 14px;
		border: 1px solid transparent;
		border-radius: 999px;
		background: var(--accent-strong);
		color: var(--text-on-accent);
		font: inherit;
		font-size: 0.8rem;
		font-weight: 700;
		white-space: nowrap;
		cursor: pointer;
	}
	.pill.quiet,
	.option {
		border-color: var(--line);
		background: var(--bg-raised);
		color: var(--text-sub);
	}
	.option[aria-pressed='true'] {
		border-color: var(--accent-strong);
		background: var(--accent-strong);
		color: var(--text-on-accent);
	}
	.pill:disabled,
	.option:disabled {
		cursor: progress;
		opacity: 0.7;
	}
	.pill:focus-visible,
	.option:focus-visible,
	.close:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.choice {
		display: inline-flex;
		flex: 0 0 auto;
		gap: 6px;
	}
	.error {
		margin: 8px 0 0;
		color: var(--danger);
		font-size: 0.8rem;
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
	.note {
		margin: 0;
		color: var(--text-faint);
		font-size: 0.78rem;
		line-height: 1.6;
	}
	.note a {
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
	@media (max-width: 520px) {
		.task.push {
			flex-wrap: wrap;
		}
		.task.push .task-text {
			flex-basis: calc(100% - 30px);
		}
		.task.push .choice {
			margin-inline-start: 30px;
		}
	}
</style>
