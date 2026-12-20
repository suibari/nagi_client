<script lang="ts">
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { failureMessage } from '$lib/errors/failure-message';
	import { m } from '$lib/i18n/i18n.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import { sessionExpiry } from '$lib/oauth/session-expiry.svelte';
	import {
		isAuthNavigationCancelled,
		oauthReady,
		session,
		setOAuthReturnTo,
		signIn,
		switchAccount,
	} from '$lib/oauth/session.svelte';
	import { grantedOptIns } from '$lib/optin/scope-optin';

	// AUTH-22・AUTH-23。landing はアプリの殻の無い全幅のTOPに置くとき。
	let { landing = false }: { landing?: boolean } = $props();
	let now = $state(Date.now());
	let busy = $state(false);
	let error = $state('');

	const expiredAccount = $derived.by(() => {
		const did = sessionExpiry.expired;
		if (!$oauthReady || $session || !did || page.url.pathname.startsWith('/oauth')) return;
		return registeredAccounts.list.find((account) => account.did === did);
	});
	const reminding = $derived(
		!!$session && !expiredAccount && sessionExpiry.remindsBeforeExpiry($session.did, now),
	);
	const returnTo = () => location.pathname + location.search + location.hash;

	// 開いたまま日をまたぐPWAでも、戻ってきたときに判定し直す。
	function refreshNow() {
		if (document.visibilityState === 'visible') now = Date.now();
	}

	async function relogin() {
		if (busy) return;
		busy = true;
		error = '';
		try {
			const current = $session;
			if (current) {
				// 満了の前に認可し直すと、そこから期限が数え直される。
				const options = await grantedOptIns();
				if ($session !== current) return;
				setOAuthReturnTo(returnTo());
				await signIn(current.did, options);
			} else if (expiredAccount) {
				// AUTH-12と同じく、そのアカウントを指定して認可へ進み、ハンドルの入力を求めない。
				await switchAccount(expiredAccount.did, returnTo());
			}
		} catch (cause) {
			const lead = m.loginStartLead();
			error = isAuthNavigationCancelled(cause)
				? m.failureRetry({ lead })
				: failureMessage(cause, lead);
		} finally {
			busy = false;
		}
	}

	function dismiss() {
		error = '';
		if (expiredAccount) sessionExpiry.clearExpired();
		else if ($session) sessionExpiry.dismissReminder($session.did);
	}
</script>

<svelte:document onvisibilitychange={refreshNow} />

{#if expiredAccount || reminding}
	<aside class="session-expiry" class:landing aria-labelledby="session-expiry-title">
		<h2 id="session-expiry-title">
			{#if !expiredAccount}
				{m.sessionExpiringTitle()}
			{:else if expiredAccount.handle}
				{m.sessionExpiredTitleFor({ handle: expiredAccount.handle })}
			{:else}
				{m.sessionExpiredTitle()}
			{/if}
		</h2>
		<p>
			{m.sessionExpiryReason()}
			{expiredAccount ? m.sessionExpiredNext() : m.sessionExpiringNext()}
		</p>
		<div class="actions">
			<Button variant="primary" size="sm" disabled={busy} onclick={() => void relogin()}>
				{#if busy}<Spinner inline size="sm" decorative />{/if}
				{expiredAccount ? m.sessionRelogin() : m.sessionReloginNow()}
			</Button>
			<Button variant="ghost" size="sm" disabled={busy} onclick={dismiss}>
				{expiredAccount ? m.sessionExpiryClose() : m.sessionExpiryLater()}
			</Button>
		</div>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
	</aside>
{/if}

<style>
	.session-expiry {
		display: grid;
		gap: 0.5rem;
		margin: 0 0 1rem;
		padding: 0.85rem 1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
		font-size: 0.85rem;
		line-height: 1.6;
	}
	.landing {
		inline-size: min(1080px, 100%);
		margin: 16px auto;
	}
	h2 {
		margin: 0;
		font-size: 0.95rem;
	}
	p {
		margin: 0;
		color: var(--text-muted);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.error {
		color: var(--danger);
	}
</style>
