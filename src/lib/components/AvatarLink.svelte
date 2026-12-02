<script lang="ts">
	import { HoverCard } from '$lib/card/hover.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import ActorHoverCard from './ActorHoverCard.svelte';
	import Avatar from './Avatar.svelte';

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
	}: {
		actor: { did: string; displayName?: string; handle?: string; avatar?: string };
		size?: 'small' | 'large';
		/** 呼び出し元固有の配置・重なりスタイルを保つための追加クラス。 */
		className?: string;
		ariaLabel?: string;
		title?: string;
		/** アバターと名前をひとつのプロフィールリンクにする。 */
		showName?: boolean;
	} = $props();

	let anchor = $state<HTMLElement>();
	const hover = new HoverCard();
	const open = () => anchor && hover.open(actor.did, anchor);

	$effect(() => () => hover.destroy());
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
>
	<Avatar {actor} {size} />
	{#if showName}<span class="actor-name">{actor.displayName || actor.handle || actor.did}</span
		>{/if}
</a>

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
