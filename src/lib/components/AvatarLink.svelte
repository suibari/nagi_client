<script lang="ts">
	import { contextMenuTrigger } from '$lib/actions/context-menu';
	import { HoverCard } from '$lib/card/hover.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import ActorHoverCard from './ActorHoverCard.svelte';
	import Avatar from './Avatar.svelte';
	import UserContextMenu from './UserContextMenu.svelte';

	/**
	 * プロフィールへ飛ぶアバターリンク。デスクトップではホバーで名刺を出す。
	 *
	 * クリック＝プロフィール遷移は据え置きで、ホバーは足すだけ。
	 */
	let {
		actor,
		size,
		className = '',
		ariaLabel = m.viewProfileAria(),
		title,
		showName = false,
		userMenu = true,
	}: {
		actor: {
			did: string;
			displayName?: string;
			handle?: string;
			avatar?: string;
			isBot?: boolean;
		};
		size?: 'small' | 'large';
		/** 呼び出し元固有の配置・重なりスタイルを保つための追加クラス。 */
		className?: string;
		ariaLabel?: string;
		title?: string;
		/** アバターと名前をひとつのプロフィールリンクにする。 */
		showName?: boolean;
		/** ユーザーの文脈メニュー（PROFILE-08）。botたんの印がアクターに無い箇所では呼び出し側で切る。 */
		userMenu?: boolean;
	} = $props();

	let anchor = $state<HTMLElement>();
	const hover = new HoverCard();
	const open = () => anchor && hover.open(actor.did, anchor);

	$effect(() => () => hover.destroy());

	let menu = $state<{ x: number; y: number }>();
	const menuEnabled = $derived(
		userMenu && !actor.isBot && Boolean($session) && $session?.did !== actor.did,
	);
	function closeMenu(restoreFocus = false) {
		menu = undefined;
		if (restoreFocus) anchor?.focus({ preventScroll: true });
	}
</script>

<a
	bind:this={anchor}
	class:with-name={showName}
	class={`avatar-link${className ? ` ${className}` : ''}`}
	href="/profile/{actor.did}"
	aria-label={showName ? undefined : ariaLabel}
	{title}
	onmouseenter={open}
	onmouseleave={hover.close}
	onfocus={open}
	onblur={hover.close}
	onclick={hover.closeNow}
	use:contextMenuTrigger={menuEnabled
		? {
				onopen: (x, y) => {
					hover.closeNow();
					menu = { x, y };
				},
			}
		: undefined}
>
	<Avatar {actor} {size} />
	{#if showName}<span class="actor-name">{actor.displayName || actor.handle || actor.did}</span
		>{/if}
</a>

{#if menu && menuEnabled}
	<UserContextMenu {actor} x={menu.x} y={menu.y} onclose={closeMenu} />
{/if}

{#if hover.card && hover.anchor}
	<ActorHoverCard
		data={hover.card}
		anchor={hover.anchor}
		onenter={hover.keep}
		onleave={hover.close}
	/>
{/if}

<style>
	.with-name {
		align-items: center;
		gap: 0.6rem;
		max-inline-size: 100%;
		border-radius: var(--r-md);
		color: inherit;
		text-decoration: none;
		vertical-align: middle;
	}
	.actor-name {
		min-inline-size: 0;
		overflow-wrap: anywhere;
	}
	.with-name:hover .actor-name {
		text-decoration: underline;
	}
</style>
