<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { reauthFailure } from '$lib/oauth/reauthorize-failure';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { getProfiles, getBlueskyMoodImport, startBlueskyMoodImport } from '$lib/api/appview';
	import { classifyBridgeError, reauthorizeBridge } from '$lib/bluesky-bridge/actions';
	import { moodImportErrorMessage, moodImportRetryText } from '$lib/bluesky-bridge/messages';
	import { canStartImport } from '$lib/bluesky-bridge/mood-import';
	import { session } from '$lib/oauth/session.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { featureEnabled } from '$lib/preferences/feature-switches';
	import Button from './Button.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * 新規作成直後の「Blueskyから引き継ぐ」案内（PROFILE-11）。どちらの項目も既定では選ばない。
	 * 閉じ方で次を親へ返す：チュートリアルへ進むか、フォローの取り込み画面へ移るか。
	 */
	let { onclose }: { onclose: (next: 'tutorial' | 'follows') => void } = $props();

	const id = 'bluesky-bridge';
	let dialog: HTMLDialogElement;
	let heading: HTMLHeadingElement;

	let mood = $state(false);
	let follows = $state(false);
	/** 感情グラフの引き継ぎを始められるか。AppView 未対応なら準備中、再開の間隔中なら待ち。 */
	let moodAvailability = $state<'checking' | 'available' | 'started' | 'cooldown' | 'unavailable'>(
		'checking',
	);
	let retryText = $state<string>();
	/** フォローの取り込みの照会（API-24）を AppView が持つか。 */
	let followsAvailable = $state(true);
	let busy = $state(false);
	let started = $state(false);
	let error = $state<ErrorText>('');
	let needsAuthorization = $state(false);

	onMount(() => {
		const previousFocus = document.activeElement;
		dialog.showModal();
		heading?.focus({ preventScroll: true });
		const previous = document.documentElement.style.overflow;
		document.documentElement.style.overflow = 'hidden';
		getBlueskyMoodImport()
			.then((view) => {
				if (canStartImport(view)) moodAvailability = 'available';
				else if (view.state === 'queued' || view.state === 'scoring' || view.state === 'done')
					moodAvailability = 'started';
				else {
					moodAvailability = 'cooldown';
					retryText = moodImportRetryText(view);
				}
			})
			.catch((cause) => {
				// 権限不足は開始時に再認可へ案内する。ここでは選べるままにする。
				moodAvailability =
					classifyBridgeError(cause) === 'unavailable' ? 'unavailable' : 'available';
			});
		// 照会のAPIが無い AppView では取り込めないので、項目を準備中にする。
		const did = $session?.did;
		if (did)
			getProfiles([did]).catch((cause) => {
				if (classifyBridgeError(cause) === 'unavailable') followsAvailable = false;
			});
		return () => {
			dialog.close();
			document.documentElement.style.overflow = previous;
			queueMicrotask(() => {
				if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
					previousFocus.focus({ preventScroll: true });
			});
		};
	});

	// アクティビティ解析を止めているあいだは選べない（PROFILE-22）。
	const activityAnalysis = featureEnabled('activityAnalysis');
	const moodSelectable = $derived(moodAvailability === 'available' && $activityAnalysis);
	const canStart = $derived(!busy && ((mood && moodSelectable) || (follows && followsAvailable)));

	async function start() {
		if (!canStart) return;
		error = '';
		needsAuthorization = false;
		if (mood && moodSelectable) {
			busy = true;
			try {
				await startBlueskyMoodImport();
			} catch (cause) {
				const kind = classifyBridgeError(cause);
				if (kind === 'auth') needsAuthorization = true;
				else if (kind === 'unavailable') {
					moodAvailability = 'unavailable';
					mood = false;
					error = m.bridgeStartFailed();
				} else error = `${moodImportErrorMessage(kind)} ${m.bridgeStartFailed()}`;
				return;
			} finally {
				busy = false;
			}
			if (!follows) {
				started = true;
				return;
			}
		}
		onclose(follows && followsAvailable ? 'follows' : 'tutorial');
	}

	async function reauthorize() {
		busy = true;
		try {
			await reauthorizeBridge(`${page.url.pathname}${page.url.search}`);
		} catch (cause) {
			error = reauthFailure(cause);
		} finally {
			busy = false;
		}
	}
</script>

<dialog
	bind:this={dialog}
	{id}
	class="bridge"
	aria-labelledby={`${id}-title`}
	oncancel={(event) => {
		event.preventDefault();
		if (!busy) onclose('tutorial');
	}}
>
	<h2 id={`${id}-title`} bind:this={heading} tabindex="-1">
		<span class="title-icon" aria-hidden="true"><Icon name="bluesky" size={18} /></span>
		{m.bridgeTitle()}
	</h2>
	{#if started}
		<p class="lead" role="status">{m.bridgeStarted()}</p>
		<footer>
			<Button variant="primary" size="sm" type="button" onclick={() => onclose('tutorial')}
				>{m.close()}</Button
			>
		</footer>
	{:else}
		<p class="lead">{m.bridgeLead()}</p>
		<div class="options">
			<label class="option" class:disabled={!moodSelectable}>
				<input type="checkbox" bind:checked={mood} disabled={!moodSelectable || busy} />
				<span class="option-text">
					<span class="option-title">
						<Icon name="chart" size={16} />
						{m.bridgeMoodTitle()}
					</span>
					<span class="option-body">{m.bridgeMoodBody()}</span>
					<span class="option-note">{m.bridgeMoodPrivacy()}</span>
					{#if !$activityAnalysis}
						<span class="option-state">{m.bridgeMoodActivityPaused()}</span>
					{:else if moodAvailability === 'unavailable'}
						<span class="option-state">{m.bridgeUnavailable()}</span>
					{:else if moodAvailability === 'started'}
						<span class="option-state">{m.bridgeAlreadyStarted()}</span>
					{:else if moodAvailability === 'cooldown' && retryText}
						<span class="option-state">{retryText}</span>
					{/if}
				</span>
			</label>
			<label class="option" class:disabled={!followsAvailable}>
				<input type="checkbox" bind:checked={follows} disabled={busy || !followsAvailable} />
				<span class="option-text">
					<span class="option-title">
						<Icon name="home" size={16} />
						{m.bridgeFollowsTitle()}
					</span>
					<span class="option-body">{m.bridgeFollowsBody()}</span>
					{#if !followsAvailable}
						<span class="option-state">{m.bridgeUnavailable()}</span>
					{/if}
				</span>
			</label>
		</div>
		{#if needsAuthorization}
			<p class="error" role="alert">{m.bridgeReauthNeeded()}</p>
		{:else if error}
			<p class="error" role="alert">{errorTextMessage(error)}</p>
			<ServiceStatusLink failure={error} />
		{/if}
		<footer>
			<Button
				variant="secondary"
				size="sm"
				type="button"
				disabled={busy}
				onclick={() => onclose('tutorial')}>{m.bridgeSkip()}</Button
			>
			{#if needsAuthorization}
				<Button variant="primary" size="sm" type="button" disabled={busy} onclick={reauthorize}
					>{m.bridgeReauthorize()}</Button
				>
			{:else}
				<Button variant="primary" size="sm" type="button" disabled={!canStart} onclick={start}
					>{m.bridgeStart()}</Button
				>
			{/if}
		</footer>
	{/if}
</dialog>

<style>
	.bridge {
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
	.bridge::backdrop {
		background: var(--scrim);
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
		margin: 8px 0 0;
		color: var(--text-sub);
		font-size: 0.88rem;
		line-height: 1.7;
	}
	.options {
		display: grid;
		gap: 8px;
		margin-block-start: 16px;
	}
	.option {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		padding: 12px;
		border: 1px solid var(--line);
		border-radius: 12px;
		cursor: pointer;
	}
	.option:has(input:checked) {
		border-color: var(--accent-strong);
		background: var(--accent-weak);
	}
	.option.disabled {
		cursor: default;
		opacity: 0.7;
	}
	.option input {
		flex: 0 0 auto;
		inline-size: 18px;
		block-size: 18px;
		margin: 2px 0 0;
		accent-color: var(--accent-strong);
	}
	.option-text {
		display: grid;
		gap: 4px;
		min-inline-size: 0;
	}
	.option-title {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 0.95rem;
		font-weight: 700;
	}
	.option-body {
		color: var(--text-sub);
		font-size: 0.82rem;
		line-height: 1.6;
	}
	.option-note {
		color: var(--text-faint);
		font-size: 0.76rem;
		line-height: 1.6;
	}
	.option-state {
		color: var(--text-muted);
		font-size: 0.78rem;
		font-weight: 700;
	}
	.error {
		margin: 12px 0 0;
		color: var(--danger);
		font-size: 0.82rem;
	}
	footer {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
		margin-block-start: 16px;
		padding-block-start: 12px;
		border-block-start: 1px solid var(--line);
	}
</style>
