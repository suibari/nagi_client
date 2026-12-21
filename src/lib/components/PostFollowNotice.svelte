<script lang="ts">
	import { postFollowNotice } from '$lib/feed/post-follow.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { page } from '$app/state';
	import ServiceStatusLink from './ServiceStatusLink.svelte';
	import Icon from './shell/Icon.svelte';

	let lastUrl = $state('');
	$effect(() => {
		const currentUrl = page.url.href;
		if (lastUrl && currentUrl !== lastUrl) postFollowNotice.clear();
		lastUrl = currentUrl;
	});
</script>

{#if postFollowNotice.current}
	<!-- 失敗は読み上げで割り込む（UI-25）。role を後から変えても読み上げられないので、通知ごとに作り直す。 -->
	{#key postFollowNotice.current}
		<aside
			class="post-follow-notice"
			class:error={postFollowNotice.current.error}
			role={postFollowNotice.current.error ? 'alert' : 'status'}
			aria-live={postFollowNotice.current.error ? 'assertive' : 'polite'}
		>
			<div class="body">
				<span class="message"
					>{postFollowNotice.current.message
						? postFollowNotice.current.message
						: postFollowNotice.current.warning
							? m.postedWithWarning({ reason: postFollowNotice.current.warning })
							: postFollowNotice.current.bluesky
								? m.bskyPosted()
								: m.postCreated()}</span
				>
				{#if postFollowNotice.current.error}
					<ServiceStatusLink
						failure={{
							message: postFollowNotice.current.message ?? '',
							statusLink: Boolean(postFollowNotice.current.statusLink),
						}}
					/>
				{/if}
			</div>
			{#if !postFollowNotice.current.href}
				<!-- 導線の無いお知らせ。 -->
			{:else if postFollowNotice.current.bluesky}
				<a
					href={postFollowNotice.current.href}
					target="_blank"
					rel="noopener noreferrer"
					onclick={() => postFollowNotice.clear()}>{m.bskyOpenInBluesky()}</a
				>
			{:else}
				<a href={postFollowNotice.current.href} onclick={() => postFollowNotice.clear()}
					>{m.viewCreatedPost()}</a
				>
			{/if}
			<button
				type="button"
				aria-label={m.dismissNotice()}
				title={m.dismissNotice()}
				onclick={() => postFollowNotice.clear()}><Icon name="cancel" size={17} /></button
			>
		</aside>
	{/key}
{/if}

<style>
	.post-follow-notice {
		position: fixed;
		z-index: 40;
		left: 50%;
		bottom: 24px;
		transform: translateX(-50%);
		box-sizing: border-box;
		width: min(420px, calc(100% - 24px));
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 11px 12px 11px 16px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
		color: var(--text);
		font-size: 13px;
	}
	.body {
		display: grid;
		gap: 4px;
		min-width: 0;
		margin-right: auto;
		overflow-wrap: anywhere;
	}
	.post-follow-notice.error {
		border-color: var(--danger);
	}
	.post-follow-notice.error .message {
		color: var(--danger);
		font-weight: 600;
	}
	.post-follow-notice > a {
		margin-left: auto;
		color: var(--accent-strong);
		font-weight: 800;
		white-space: nowrap;
	}
	.post-follow-notice button {
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 32px;
		height: 32px;
		padding: 0;
		border: 0;
		border-radius: var(--r-sm);
		background: transparent;
		color: var(--text-muted);
	}
	.post-follow-notice button:hover {
		background: var(--accent-softer);
		color: var(--accent-strong);
	}
	@media (max-width: 767px) {
		.post-follow-notice {
			bottom: calc(82px + env(safe-area-inset-bottom));
		}
	}
</style>
