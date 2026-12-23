<script lang="ts">
	import { linksToServiceStatus, type ErrorText } from '$lib/errors/failure-message';
	import { m } from '$lib/i18n/i18n.svelte';
	import { serviceStatusUrl } from '$lib/service-status';

	/** 失敗の文言に添えるリンク（UI-27）。Nagi のサーバーを名指しした失敗のときだけ描く。 */
	let {
		failure,
		role,
		onDark = false,
	}: {
		failure: ErrorText | null | undefined;
		/** メニューの中に置くときの役割。 */
		role?: 'menuitem';
		/** 配色によらず暗い面（動画の上など）に置くとき。 */
		onDark?: boolean;
	} = $props();
</script>

{#if linksToServiceStatus(failure)}
	<a
		class="service-status-link"
		class:on-dark={onDark}
		href={serviceStatusUrl()}
		target="_blank"
		rel="noreferrer noopener"
		{role}>{m.serviceStatusView()}</a
	>
{/if}

<style>
	.service-status-link {
		/* 文言の次の行に置く。押せる範囲は文字の幅だけにする。 */
		display: block;
		inline-size: fit-content;
		max-inline-size: 100%;
		color: var(--accent-strong);
		font-size: 13px;
		font-weight: 700;
		line-height: 1.6;
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.service-status-link.on-dark {
		color: inherit;
		font-size: inherit;
	}
	.service-status-link:focus-visible {
		outline: 3px solid var(--focus-ring);
		outline-offset: 2px;
	}
	.service-status-link[role='menuitem'] {
		margin: 2px 10px 6px;
	}
</style>
