<script lang="ts">
	import { tick } from 'svelte';
	import { portal } from '$lib/actions/portal';
	import { m } from '$lib/i18n/i18n.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';
	import type { ActorView } from '$lib/api/types';

	/** アバターの右クリック／長押しメニュー（PROFILE-08）。 */
	let {
		actor,
		x,
		y,
		onclose,
	}: {
		actor: { did: string; displayName?: string; handle?: string; avatar?: string };
		x: number;
		y: number;
		onclose: (restoreFocus?: boolean) => void;
	} = $props();

	let popup = $state<HTMLDivElement>();
	let style = $state('');
	let message = $state('');
	let busy = $state(false);
	const DONE_NOTICE_MS = 1200;

	const name = $derived(actor.displayName || actor.handle || actor.did);
	const muted = $derived(mutes.hasActor(actor.did));
	const inHome = $derived(privateList.has(actor.did));
	const homeFull = $derived(!inHome && privateList.members.length >= privateList.limit);

	function view(): ActorView {
		return {
			did: actor.did,
			handle: actor.handle ?? actor.did,
			...(actor.displayName ? { displayName: actor.displayName } : {}),
			...(actor.avatar ? { avatar: actor.avatar } : {}),
		};
	}

	async function run(action: () => Promise<void>, done: string, failed: string) {
		if (busy) return;
		busy = true;
		message = '';
		try {
			await action();
			message = done;
			setTimeout(() => onclose(), DONE_NOTICE_MS);
		} catch {
			message = failed;
			busy = false;
		}
	}

	function toggleMute() {
		const next = !muted;
		void run(
			() => mutes.toggleActor(view(), next),
			next ? m.userMenuMuted() : m.userMenuUnmuted(),
			m.muteUpdateFailed(),
		);
	}

	function toggleHome() {
		const next = !inHome;
		void run(
			() => privateList.toggle(view(), next),
			next ? m.userMenuHomeAdded() : m.userMenuHomeRemoved(),
			m.homeListUpdateFailed(),
		);
	}

	$effect(() => {
		if (!popup) return;
		const target = popup;
		const margin = 8;
		const width = target.offsetWidth;
		const height = target.offsetHeight;
		const left = Math.max(margin, Math.min(x, window.innerWidth - margin - width));
		// 下に入らなければ指の上へ出す（長押しの指でメニューが隠れないように）。
		const top = y + height + margin <= window.innerHeight ? y : Math.max(margin, y - height);
		style = `left:${left}px;top:${top}px;`;
		void tick().then(() =>
			target
				.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
				?.focus({ preventScroll: true }),
		);
	});

	$effect(() => {
		const outside = (event: PointerEvent) => {
			if (!popup?.contains(event.target as Node)) onclose();
		};
		const keydown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.stopPropagation();
				onclose(true);
			}
		};
		document.addEventListener('pointerdown', outside, true);
		document.addEventListener('keydown', keydown, true);
		return () => {
			document.removeEventListener('pointerdown', outside, true);
			document.removeEventListener('keydown', keydown, true);
		};
	});

	function keydown(event: KeyboardEvent) {
		const items = [
			...(popup?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []),
		];
		if (!items.length) return;
		const current = Math.max(0, items.indexOf(document.activeElement as HTMLButtonElement));
		let next: number | undefined;
		if (event.key === 'ArrowDown') next = (current + 1) % items.length;
		if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
		if (event.key === 'Tab') {
			onclose();
			return;
		}
		if (next === undefined) return;
		event.preventDefault();
		items[next]?.focus();
	}
</script>

<div
	class="user-context-menu"
	role="menu"
	tabindex="-1"
	aria-label={m.userMenuAria({ name })}
	bind:this={popup}
	{style}
	use:portal
	onkeydown={keydown}
>
	<button
		type="button"
		role="menuitem"
		disabled={busy || mutes.isPending(actor.did)}
		onclick={toggleMute}
	>
		{muted ? m.unmuteUser() : m.muteUser()}
	</button>
	{#if privateList.loaded}
		<button
			type="button"
			role="menuitem"
			disabled={busy || homeFull || privateList.isPending(actor.did)}
			onclick={toggleHome}
		>
			{inHome ? m.homeListRemove() : m.homeListAdd()}
		</button>
	{/if}
	{#if message || (privateList.loaded && homeFull)}
		<p class="message" role="status">{message || m.homeListLimitReached()}</p>
	{/if}
</div>

<style>
	.user-context-menu {
		position: fixed;
		z-index: 160;
		display: grid;
		min-inline-size: 180px;
		max-inline-size: min(280px, calc(100vw - 16px));
		padding: 4px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
	}
	button {
		min-block-size: 40px;
		padding: 8px 12px;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		text-align: start;
		cursor: pointer;
	}
	button:hover:not(:disabled),
	button:focus-visible {
		background: var(--bg);
		outline: none;
	}
	button:disabled {
		color: var(--text-faint);
		cursor: default;
	}
	.message {
		margin: 4px 8px;
		color: var(--text-faint);
		font-size: 0.8rem;
	}
</style>
