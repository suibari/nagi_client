<script lang="ts">
	import { errorTextMessage, type ErrorText } from '$lib/errors/failure-message';
	import ServiceStatusLink from '$lib/components/ServiceStatusLink.svelte';
	import { tick } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { registeredAccounts } from '$lib/oauth/accounts.svelte';
	import {
		accountSwitchFailure,
		addAccount,
		chooseAccount,
		logOutCurrent,
	} from '$lib/oauth/account-actions';
	import Avatar from '../Avatar.svelte';
	import Icon from './Icon.svelte';

	let { currentDid }: { currentDid: string } = $props();

	let open = $state(false);
	let failure = $state<ErrorText>('');
	let trigger = $state<HTMLButtonElement>();
	let popup = $state<HTMLDivElement>();
	let wrap = $state<HTMLDivElement>();
	let position = $state({ bottom: 0, left: 0 });

	// 今のアカウントを先頭に置き、ほかは登録した順に並べる。
	const accounts = $derived([
		...registeredAccounts.list.filter((account) => account.did === currentDid),
		...registeredAccounts.list.filter((account) => account.did !== currentDid),
	]);

	// 左メニューは縦スクロールするので、画面基準でアカウント欄の上に開く。
	function place() {
		const rect = trigger?.closest('.account-card')?.getBoundingClientRect();
		if (!rect) return;
		position = { left: rect.left, bottom: window.innerHeight - rect.top + 6 };
	}

	$effect(() => {
		if (!open) return;
		const outside = (event: MouseEvent) => {
			if (!wrap?.contains(event.target as Node)) close();
		};
		const escape = (event: KeyboardEvent) => {
			if (event.key === 'Escape') close();
		};
		const dismiss = () => close(false);
		document.addEventListener('click', outside);
		document.addEventListener('keydown', escape);
		window.addEventListener('resize', dismiss);
		return () => {
			document.removeEventListener('click', outside);
			document.removeEventListener('keydown', escape);
			window.removeEventListener('resize', dismiss);
		};
	});

	async function toggle() {
		if (open) return close();
		failure = '';
		place();
		open = true;
		await tick();
		popup?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
	}
	function close(restoreFocus = true) {
		open = false;
		if (restoreFocus) void tick().then(() => trigger?.focus({ preventScroll: true }));
	}
	function keydown(event: KeyboardEvent) {
		const items = [...(popup?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
		if (!items.length) return;
		const current = Math.max(0, items.indexOf(document.activeElement as HTMLElement));
		let next: number | undefined;
		if (event.key === 'ArrowDown') next = (current + 1) % items.length;
		if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
		if (event.key === 'Home') next = 0;
		if (event.key === 'End') next = items.length - 1;
		if (next === undefined) return;
		event.preventDefault();
		items[next]?.focus();
	}

	async function choose(did: string) {
		if (did === currentDid) return close();
		failure = '';
		try {
			await chooseAccount(did);
		} catch (error) {
			failure = accountSwitchFailure(error);
		}
	}
</script>

<div class="account-menu" bind:this={wrap}>
	<button
		bind:this={trigger}
		class="ghost account-menu-trigger"
		type="button"
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label={m.accountMenuAria()}
		title={m.accountMenuAria()}
		onclick={() => void toggle()}><Icon name="moreHorizontal" size={19} /></button
	>
	{#if open}
		<div
			bind:this={popup}
			class="account-menu-popup"
			role="menu"
			tabindex="-1"
			aria-label={m.accountMenuAria()}
			style:bottom="{position.bottom}px"
			style:left="{position.left}px"
			onkeydown={keydown}
		>
			{#each accounts as account (account.did)}
				{@const current = account.did === currentDid}
				<button
					type="button"
					role="menuitem"
					class="account-choice"
					aria-current={current ? 'true' : undefined}
					onclick={() => void choose(account.did)}
				>
					<Avatar actor={account} size="small" />
					<span class="account-choice-who">
						<strong>{account.displayName || account.handle || m.meFallback()}</strong>
						<span>@{account.handle ?? account.did}</span>
					</span>
					{#if current}<span class="account-choice-current" title={m.accountCurrent()}
							><Icon name="check" size={18} /><span class="visually-hidden"
								>{m.accountCurrent()}</span
							></span
						>{/if}
				</button>
			{/each}
			{#if failure}<p class="account-menu-error" role="alert">{errorTextMessage(failure)}</p>
				<ServiceStatusLink {failure} role="menuitem" />{/if}
			<hr />
			<button
				type="button"
				role="menuitem"
				onclick={() => void addAccount().then(() => close(false))}
			>
				<Icon name="plus" size={20} /><span>{m.addAccount()}</span>
			</button>
			<button type="button" role="menuitem" onclick={() => void logOutCurrent()}>
				<Icon name="logout" size={20} /><span>{m.signOut()}</span>
			</button>
		</div>
	{/if}
</div>

<style>
	.account-menu {
		margin-left: auto;
		flex: 0 0 auto;
	}
	.account-menu-trigger {
		display: grid;
		place-items: center;
		padding: 6px;
		border-radius: 50%;
	}
	.account-menu-popup {
		position: fixed;
		z-index: 30;
		display: grid;
		gap: 2px;
		inline-size: 260px;
		max-inline-size: calc(100vw - 16px);
		padding: 5px;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
		box-shadow: var(--shadow-pop);
	}
	.account-menu-popup button {
		display: flex;
		align-items: center;
		gap: 10px;
		min-block-size: 38px;
		padding: 6px 10px;
		border: 0;
		border-radius: var(--r-sm);
		background: transparent;
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		color: var(--text-muted);
		text-align: left;
		cursor: pointer;
	}
	.account-menu-popup button:hover,
	.account-menu-popup button:focus-visible {
		background: var(--surface-1);
		color: var(--text);
	}
	.account-choice-who {
		min-inline-size: 0;
		display: grid;
		line-height: 1.3;
	}
	.account-choice-who strong,
	.account-choice-who span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.account-choice-who strong {
		color: var(--text-strong);
	}
	.account-choice-who span {
		font-size: 12px;
		font-weight: 400;
		color: var(--text-faint);
	}
	.account-choice-current {
		margin-left: auto;
		display: grid;
		color: var(--accent);
	}
	.account-menu-popup hr {
		margin: 3px 4px;
		border: 0;
		border-top: 1px solid var(--line);
	}
	.account-menu-error {
		margin: 2px 10px;
		font-size: 12px;
		color: var(--danger);
	}
</style>
