<script lang="ts">
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import { handleNavClick, isActive, isMenuActive, visibleMenuItems, type NavMenu } from './nav';
	import { featureSwitches } from '$lib/preferences/feature-switches';
	import Icon from './Icon.svelte';
	import NavBadge from './NavBadge.svelte';
	import { decorateSiblingUrl } from '$lib/sso/links';
	import { session } from '$lib/oauth/session.svelte';

	let { menu }: { menu: NavMenu } = $props();
	const notice = $derived(menu.notice);
	const visibleItems = $derived(visibleMenuItems(menu, $featureSwitches));

	let open = $state(false);
	let trigger = $state<HTMLButtonElement>();
	let popup = $state<HTMLDivElement>();
	let wrap = $state<HTMLDivElement>();
	let position = $state({ top: 0, left: 0 });

	// 左メニューは縦スクロールするので、中に絶対配置すると横方向が切れる。画面基準で置く。
	function place() {
		const rect = trigger?.getBoundingClientRect();
		if (!rect) return;
		const height = popup?.offsetHeight ?? 0;
		position = {
			left: rect.right + 6,
			top: Math.max(8, Math.min(rect.top, window.innerHeight - height - 8)),
		};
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
		place();
		open = true;
		await tick();
		place();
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
</script>

<div class="side-nav-more" bind:this={wrap}>
	<button
		bind:this={trigger}
		type="button"
		class="side-nav-item"
		class:active={isMenuActive(page.url.pathname, menu)}
		title={menu.label()}
		aria-haspopup="menu"
		aria-expanded={open}
		onclick={() => void toggle()}
	>
		<span class="nav-icon">
			<Icon name={menu.icon} />
			{#if !open}<NavBadge unread={notice} style="dot" aria={() => menu.label()} />{/if}
		</span><span class="label">{menu.label()}</span>
	</button>
	{#if open}
		<div
			bind:this={popup}
			class="side-nav-popup"
			role="menu"
			tabindex="-1"
			aria-label={menu.label()}
			style:top="{position.top}px"
			style:left="{position.left}px"
			onkeydown={keydown}
		>
			{#each visibleItems as item (item.href)}
				<a
					href={item.external && $session ? decorateSiblingUrl(item.href) : item.href}
					target={item.external ? '_blank' : undefined}
					rel={item.external ? 'noopener' : undefined}
					role="menuitem"
					class:active={isActive(page.url.pathname, item.href)}
					aria-current={isActive(page.url.pathname, item.href) ? 'page' : undefined}
					onclick={(event) => {
						handleNavClick(event, page.url.pathname, item.href);
						close(false);
					}}
				>
					<span class="nav-icon">
						<Icon name={item.icon} size={20} />
						{#if item.badge && !item.external}<NavBadge
								{...item.badge}
								style={item.badge.style === 'text' ? 'dot' : item.badge.style}
							/>{/if}
						{#if item.iconBadge}<NavBadge {...item.iconBadge} />{/if}
					</span><span>{item.label()}</span>
					{#if item.external}
						<Icon name="external" size={16} />
						{#if item.badge}<NavBadge {...item.badge} />{/if}
					{/if}
				</a>
			{/each}
		</div>
	{/if}
</div>

<style>
	.side-nav-popup {
		position: fixed;
		display: grid;
		gap: 2px;
		min-inline-size: 180px;
		padding: 5px;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		background: var(--bg-raised);
		box-shadow: var(--shadow-pop);
	}
	.side-nav-popup a {
		display: flex;
		align-items: center;
		gap: 10px;
		min-block-size: 38px;
		padding: 0 10px;
		border-radius: var(--r-sm);
		font-size: 14px;
		font-weight: 600;
		color: var(--text-muted);
	}
	.side-nav-popup a:hover,
	.side-nav-popup a:focus-visible {
		background: var(--surface-1);
		color: var(--text);
	}
	.side-nav-popup a.active {
		background: var(--accent-weak);
		color: var(--text);
	}
	.side-nav-popup a.active :global(.icon) {
		color: var(--accent);
	}
</style>
