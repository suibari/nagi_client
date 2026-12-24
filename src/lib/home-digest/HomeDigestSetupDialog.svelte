<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { getPreferences, putPreferences } from '$lib/api/appview';
	import type { NotificationPreferences } from '$lib/api/types';
	import Icon from '$lib/components/shell/Icon.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import ToggleSwitch from '$lib/components/ToggleSwitch.svelte';
	import { feedTabs } from '$lib/feed-tabs/feed-tabs.svelte';
	import { tabIdentity } from '$lib/feed-tabs/types';
	import { m } from '$lib/i18n/i18n.svelte';
	import { enablePush, isPushSupported, pushState } from '$lib/notifications/push.svelte';
	import {
		isNotificationCategoryEnabled,
		withNotificationCategory,
	} from '$lib/notifications/preferences';
	import { session } from '$lib/oauth/session.svelte';
	import { hasOthersInHome } from '$lib/private-list/guide.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';

	/** おるすばんbotたんの準備（PROFILE-27 / PROFILE-28）。 */
	let { onclose }: { onclose: () => void } = $props();

	const id = 'home-digest-setup';
	let dialog: HTMLDialogElement;
	let heading: HTMLHeadingElement;

	let loading = $state(true);
	let loadFailed = $state(false);
	let notificationPreferences = $state<NotificationPreferences>({});
	let pushSaving = $state(false);
	let error = $state('');
	/** Push をオンにしたが、この端末に登録できなかった（PROFILE-28）。 */
	let pushNotRegistered = $state(false);

	const did = $derived($session?.did);
	/** botたんのほかに誰かがリストにいるか（FEED-26 と同じ判定）。 */
	const listDone = $derived(
		Boolean(did) && privateList.loaded && hasOthersInHome(privateList.members, did!),
	);
	const homeTabDone = $derived(feedTabs.tabs.some((tab) => tabIdentity(tab) === 'list:home'));
	/** 未設定はオフ（NOTIFY-19）。 */
	const pushOn = $derived(isNotificationCategoryEnabled(notificationPreferences, 'homeDigest'));
	const complete = $derived(!loading && !loadFailed && listDone && homeTabDone);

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

	/** ほかのタブの並びは変えず、末尾に足す（PROFILE-28）。 */
	function addHomeTab() {
		if (homeTabDone) return;
		feedTabs.replace([...feedTabs.tabs, { id: 'home', kind: 'list', source: 'home' }]);
	}

	async function togglePush(enabled: boolean) {
		if (pushSaving) return;
		pushSaving = true;
		error = '';
		pushNotRegistered = false;
		const previous = notificationPreferences;
		const next = withNotificationCategory(previous, 'homeDigest', enabled);
		notificationPreferences = next;
		try {
			// 登録できなくても設定は保存する（PROFILE-28）。許可のダイアログは押した直後に出す。
			if (enabled && !pushState.registered)
				pushNotRegistered = !(isPushSupported() && (await enablePush()));
			const view = await putPreferences({
				notificationPreferences: next,
				notificationPreferencesUpdatedAt: new Date().toISOString(),
			});
			notificationPreferences = view.notificationPreferences ?? next;
		} catch (caught) {
			console.error('[home-digest-setup] push save failed', caught);
			notificationPreferences = previous;
			pushNotRegistered = false;
			error = m.homeDigestSetupSaveFailed();
		} finally {
			pushSaving = false;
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
	</header>
	<p class="lead">{complete ? m.homeDigestSetupLeadDone() : m.homeDigestSetupLead()}</p>

	{#if loading}
		<div class="loading"><Spinner /></div>
	{:else if loadFailed}
		<p class="error" role="alert">{m.homeDigestSetupLoadFailed()}</p>
		<button type="button" class="pill" onclick={load}>{m.retry()}</button>
	{:else}
		<ul class="tasks">
			<li class="task with-action" class:finished={listDone}>
				<span class="task-icon" aria-hidden="true">
					<Icon name={listDone ? 'checkCircle' : 'user'} size={18} />
				</span>
				<span class="task-text">
					<span class="task-title">
						{m.homeDigestSetupListTitle()}
						{#if listDone}<span class="visually-hidden">（{m.tutorialDoneAria()}）</span>{/if}
					</span>
					<span class="task-body">{m.homeDigestSetupListBody()}</span>
				</span>
				{#if !listDone}
					<button type="button" class="pill" onclick={openFollows}>
						{m.homeDigestSetupFollowsAction()}
					</button>
				{/if}
			</li>
			<li class="task with-action" class:finished={homeTabDone}>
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
			<li class="task">
				<span class="task-icon" aria-hidden="true"><Icon name="bell" size={18} /></span>
				<span class="task-text">
					<span class="task-title" id={`${id}-push`}>{m.homeDigestSetupPushTitle()}</span>
					<span class="task-body" id={`${id}-push-body`}>{m.homeDigestSetupPushBody()}</span>
					{#if pushNotRegistered}
						<span class="task-note" role="status">{m.homeDigestSetupPushNotRegistered()}</span>
					{/if}
				</span>
				{#if pushSaving}<Spinner size="sm" inline />{/if}
				<ToggleSwitch
					checked={pushOn}
					labelledby={`${id}-push`}
					describedby={`${id}-push-body`}
					disabled={pushSaving}
					onchange={(enabled) => void togglePush(enabled)}
				/>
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
	.pill {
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
	.pill:disabled {
		cursor: progress;
		opacity: 0.7;
	}
	.pill:focus-visible,
	.close:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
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
	/* 狭い幅では、ボタンを説明の下へ回して文字を潰さない。 */
	@media (max-width: 520px) {
		.task.with-action {
			flex-wrap: wrap;
		}
		.task.with-action .task-text {
			flex-basis: calc(100% - 30px);
		}
		.task.with-action .pill {
			margin-inline-start: 30px;
		}
	}
</style>
