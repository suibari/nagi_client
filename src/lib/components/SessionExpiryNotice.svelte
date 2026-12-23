<script lang="ts">
	import { describeFailure, errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { authStartServer } from '$lib/errors/failure-server';
	import { m } from '$lib/i18n/i18n.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import { sessionExpiry } from '$lib/oauth/session-expiry.svelte';
	import {
		isAuthNavigationCancelled,
		oauthReady,
		session,
		switchAccount,
	} from '$lib/oauth/session.svelte';

	// AUTH-22。landing はアプリの殻の無い全幅のTOPに置くとき。
	let { landing = false }: { landing?: boolean } = $props();
	let busy = $state(false);
	let error = $state<ErrorText>('');

	const expiredAccount = $derived.by(() => {
		const did = sessionExpiry.expired;
		if (!$oauthReady || $session || !did || page.url.pathname.startsWith('/oauth')) return;
		return registeredAccounts.list.find((account) => account.did === did);
	});
	// どのアカウントか迷いうるのは、端末に複数のアカウントがあるときだけ。
	const handle = $derived(registeredAccounts.list.length > 1 ? expiredAccount?.handle : undefined);

	async function relogin() {
		if (busy || !expiredAccount) return;
		busy = true;
		error = '';
		try {
			// AUTH-12と同じく、そのアカウントを指定して認可へ進み、ハンドルの入力を求めない。
			await switchAccount(expiredAccount.did, location.pathname + location.search + location.hash);
		} catch (cause) {
			const lead = m.loginStartLead();
			error = isAuthNavigationCancelled(cause)
				? m.failureRetry({ lead })
				: describeFailure(cause, lead, { server: authStartServer });
		} finally {
			busy = false;
		}
	}

	function dismiss() {
		error = '';
		sessionExpiry.clearExpired();
	}
</script>

{#if expiredAccount}
	<aside class="session-expiry" class:landing aria-labelledby="session-expiry-lead">
		<p id="session-expiry-lead">
			{handle ? m.sessionReloginLeadFor({ handle }) : m.sessionReloginLead()}
		</p>
		<div class="actions">
			<Button variant="primary" size="sm" disabled={busy} onclick={() => void relogin()}>
				{#if busy}<Spinner inline size="sm" decorative />{/if}
				{m.sessionRelogin()}
			</Button>
			<Button variant="ghost" size="sm" disabled={busy} onclick={dismiss}>
				{m.sessionExpiryClose()}
			</Button>
		</div>
		{#if error}<p class="error" role="alert">{errorTextMessage(error)}</p>
			<ServiceStatusLink failure={error} />{/if}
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
