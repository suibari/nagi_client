<script lang="ts">
	import { untrack } from 'svelte';
	import { getWrapped, isAuthorizationError, putWrappedShare } from '$lib/api/appview';
	import type { WrappedView } from '$lib/api/types';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { wrappedYear } from '$lib/seasonal/calendar';
	import { markSeasonalSeen } from '$lib/seasonal/notice.svelte';
	import { isSeasonPreview } from '$lib/seasonal/preview';
	import { wrappedShareUrl } from '$lib/seasonal/wrapped';
	import Button from '../Button.svelte';
	import PermissionRefreshButton from '../PermissionRefreshButton.svelte';
	import SeasonPreviewBanner from './SeasonPreviewBanner.svelte';
	import ShareActions from '../share/ShareActions.svelte';
	import WrappedHeader from './WrappedHeader.svelte';
	import WrappedReport from './WrappedReport.svelte';

	/**
	 * アクティビティの「ふりかえり」タブ（SEASON-06/07）。本人の結果を読み、シェアを切り替える。
	 * demo を渡すと API を呼ばずにその結果を描く（開発用のデモページ）。
	 * requestPreview は運営者の公開前プレビューを頼む（SEASON-28）。切り替えは応答の preview で決める。
	 */
	let {
		did,
		demo,
		requestPreview = false,
	}: { did: string; demo?: WrappedView; requestPreview?: boolean } = $props();

	// demo はデモページで最初に渡すだけで、あとから差し替えない。
	let view = $state<WrappedView | undefined>(untrack(() => demo));
	let loading = $state(untrack(() => !demo));
	let error = $state('');
	let needsAuth = $state(false);
	let confirming = $state(false);
	let busy = $state(false);
	let shareError = $state('');

	const year = $derived(demo?.year ?? wrappedYear());
	// プレビューではシェアも既読も送らない（SEASON-28）。
	const previewing = $derived(isSeasonPreview(view));
	const shareUrl = $derived(
		wrappedShareUrl(typeof location === 'undefined' ? '' : location.origin, did, year, i18n.locale),
	);

	$effect(() => {
		if (demo) return;
		let active = true;
		view = undefined;
		loading = true;
		error = '';
		needsAuth = false;
		getWrapped(did, year, 'required', { preview: requestPreview })
			.then((result) => {
				if (!active) return;
				view = result;
			})
			.catch((cause) => {
				if (!active) return;
				if (isAuthorizationError(cause)) needsAuth = true;
				else error = m.wrappedLoadError();
			})
			.finally(() => {
				if (active) loading = false;
			});
		return () => {
			active = false;
		};
	});

	// 結果を画面に出したら既読にする（未読の点を消す）。
	$effect(() => {
		if (!demo && !previewing && view?.status === 'ready')
			void markSeasonalSeen('wrapped', view.year);
	});

	async function setShared(shared: boolean) {
		if (!view || busy || previewing) return;
		busy = true;
		shareError = '';
		try {
			if (!demo) await putWrappedShare(view.year, shared);
			view = { ...view, shared };
			confirming = false;
		} catch (cause) {
			if (isAuthorizationError(cause)) needsAuth = true;
			shareError = m.wrappedShareFailed();
		} finally {
			busy = false;
		}
	}
</script>

<div class="panel">
	{#if previewing}
		<SeasonPreviewBanner />
	{/if}
	{#if loading}
		<p class="status" role="status">…</p>
	{:else if needsAuth}
		<div class="notice">
			<p>{m.wrappedNeedsAuth()}</p>
			<PermissionRefreshButton />
		</div>
	{:else if error}
		<p class="status" role="alert">{error}</p>
	{:else if view?.status === 'preparing'}
		<p class="status">{m.wrappedPreparing()}</p>
	{:else if view?.status === 'empty'}
		<p class="status">{m.wrappedEmpty()}</p>
	{:else if view}
		<WrappedHeader {view} owner />
		{#if !previewing}
			<section class="share">
				{#if view.shared}
					<p class="share-note">{m.wrappedSharedNote()}</p>
					<ShareActions
						kind="wrapped"
						url={shareUrl}
						text={m.wrappedShareText({ year: view.year })}
					/>
					<Button variant="ghost" size="sm" disabled={busy} onclick={() => setShared(false)}>
						{m.wrappedUnshare()}
					</Button>
				{:else if confirming}
					<div class="confirm" role="group" aria-labelledby="wrapped-share-title">
						<h3 id="wrapped-share-title">{m.wrappedShareConfirmTitle()}</h3>
						<p>{m.wrappedShareConfirmBody()}</p>
						<p class="small">{m.wrappedShareConfirmCache()}</p>
						<div class="row">
							<Button variant="primary" disabled={busy} onclick={() => setShared(true)}>
								{m.wrappedShare()}
							</Button>
							<Button variant="ghost" disabled={busy} onclick={() => (confirming = false)}>
								{m.cancel()}
							</Button>
						</div>
					</div>
				{:else}
					<p class="share-note">{m.wrappedPrivateNote()}</p>
					<Button variant="secondary" onclick={() => (confirming = true)}>{m.wrappedShare()}</Button
					>
				{/if}
				{#if shareError}<p class="error" role="alert">{shareError}</p>{/if}
			</section>
		{/if}
		<WrappedReport {view} />
	{/if}
</div>

<style>
	.panel {
		display: grid;
		gap: 1rem;
		padding: 1rem;
		max-width: 720px;
	}
	.status {
		margin: 2rem 0;
		text-align: center;
		color: var(--text-muted);
	}
	.notice {
		display: grid;
		gap: 0.6rem;
		justify-items: start;
	}
	.share {
		display: grid;
		gap: 0.6rem;
		justify-items: start;
	}
	.share-note {
		margin: 0;
		font-size: 0.85rem;
		color: var(--text-muted);
	}
	.confirm {
		display: grid;
		gap: 0.5rem;
		padding: 1rem;
		border: 1px solid var(--accent-border);
		border-radius: var(--radius-m, 12px);
		background: var(--accent-softer);
	}
	.confirm h3 {
		margin: 0;
		font-size: 0.95rem;
	}
	.confirm p {
		margin: 0;
		font-size: 0.88rem;
		line-height: 1.7;
	}
	.confirm .small {
		font-size: 0.8rem;
		color: var(--text-muted);
	}
	.row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 0.85rem;
	}
</style>
