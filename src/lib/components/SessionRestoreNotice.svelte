<script lang="ts">
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import { onMount } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { authStartServer } from '$lib/errors/failure-server';
	import {
		hadRecentSession,
		isAuthNavigationCancelled,
		oauthReady,
		reloginWhileRestoring,
		restoreWaiting,
	} from '$lib/oauth/session.svelte';
	import { describeRestoreWaiting, retryRestoreNow } from '$lib/oauth/restore-retry';

	/** 直近にログインしていた端末で、確認中と出すまでの時間（AUTH-02）。 */
	const SLOW_CHECK_MS = 2_000;
	let slow = $state(false);
	onMount(() => {
		if ($oauthReady || !hadRecentSession()) return;
		const timer = setTimeout(() => (slow = true), SLOW_CHECK_MS);
		return () => clearTimeout(timer);
	});
	const notice = $derived<ErrorText | undefined>(
		$oauthReady
			? undefined
			: $restoreWaiting
				? describeRestoreWaiting($restoreWaiting)
				: slow
					? m.oauthRestoreChecking()
					: undefined,
	);
	// 理由の分からない失敗は待っても直らないことがあるので、抜け出す操作を添える。
	const canRelogin = $derived(!$oauthReady && $restoreWaiting?.kind === 'unknown');
	let busy = $state(false);
	let error = $state<ErrorText>('');

	async function relogin() {
		if (busy) return;
		busy = true;
		error = '';
		try {
			await reloginWhileRestoring(location.pathname + location.search + location.hash);
		} catch (cause) {
			const lead = m.loginStartLead();
			error = isAuthNavigationCancelled(cause)
				? m.failureRetry({ lead })
				: describeFailure(cause, lead, { server: authStartServer });
		} finally {
			busy = false;
		}
	}
</script>

<!-- 読み上げに変化が伝わるよう、枠は常に置く。 -->
<div class="session-restore-region" aria-live="polite">
	{#if notice}
		<div class="session-restore-notice" class:stacked={canRelogin}>
			<Spinner inline size="sm" decorative />
			<div class="message">
				<span>{errorTextMessage(notice)}</span>
				<ServiceStatusLink failure={notice} />
				{#if canRelogin && error}
					<p class="error" role="alert">{errorTextMessage(error)}</p>
					<ServiceStatusLink failure={error} />
				{/if}
			</div>
			{#if $restoreWaiting}
				<span class="action"
					>{#if canRelogin}
						<Button variant="ghost" size="sm" disabled={busy} onclick={() => void relogin()}>
							{#if busy}<Spinner inline size="sm" decorative />{/if}
							{m.oauthRestoreRelogin()}
						</Button>
					{/if}<Button size="sm" onclick={retryRestoreNow}>{m.oauthRestoreRetryNow()}</Button></span
				>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* レート制限の待ちと同じ置き方。確認中も下の要素を押せるようにする。 */
	.session-restore-region {
		position: fixed;
		z-index: 39;
		inset-block-start: calc(12px + env(safe-area-inset-top));
		inset-inline: 12px;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.session-restore-notice {
		box-sizing: border-box;
		max-inline-size: 460px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 10px 14px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
		color: var(--text);
		font-size: 13px;
		line-height: 1.6;
		pointer-events: auto;
	}
	.message {
		display: grid;
		gap: 4px;
		min-inline-size: 0;
	}
	.action {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 8px;
	}
	.error {
		margin: 0;
		color: var(--danger);
	}
	/* 操作が2つのときは、幅にかかわらず次の行へ送る。 */
	.stacked {
		flex-wrap: wrap;
	}
	.stacked .message {
		flex: 1 1 calc(100% - 48px);
	}
	.stacked .action {
		margin-inline-start: auto;
	}
	@media (max-width: 767px) {
		.session-restore-region {
			inset-block: auto calc(82px + env(safe-area-inset-bottom));
		}
	}
	/* 狭い幅では文言が縦に細長くならないよう、ボタンを次の行へ送る。 */
	@media (max-width: 480px) {
		.session-restore-notice {
			flex-wrap: wrap;
		}
		.message {
			flex: 1 1 calc(100% - 48px);
		}
		.action {
			margin-inline-start: auto;
		}
	}
</style>
