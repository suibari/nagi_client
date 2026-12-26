<script lang="ts">
	import { untrack } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { getWrapped, isAuthorizationError, putWrappedShare } from '$lib/api/appview';
	import type { WrappedView } from '$lib/api/types';
	import { dateLocale, i18n, m } from '$lib/i18n/i18n.svelte';
	import { wrappedYear } from '$lib/seasonal/calendar';
	import { markSeasonalSeen } from '$lib/seasonal/notice.svelte';
	import {
		WRAPPED_PREVIEW_POLL_LIMIT_MS,
		WRAPPED_PREVIEW_POLL_MS,
		formatPreviewGeneratedAt,
		isSeasonPreview,
		withoutPreviewRefresh,
		wrappedPreviewGenerating,
	} from '$lib/seasonal/preview';
	import { wrappedShareUrl } from '$lib/seasonal/wrapped';
	import Button from '../Button.svelte';
	import Spinner from '../Spinner.svelte';
	import PermissionRefreshButton from '../PermissionRefreshButton.svelte';
	import SeasonPreviewBanner from './SeasonPreviewBanner.svelte';
	import ShareActions from '../share/ShareActions.svelte';
	import WrappedHeader from './WrappedHeader.svelte';
	import WrappedReport from './WrappedReport.svelte';

	/**
	 * アクティビティの「ふりかえり」タブ（SEASON-06/07）。本人の結果を読み、シェアを切り替える。
	 * demo を渡すと API を呼ばずにその結果を描く（開発用のデモページ）。
	 * requestPreview は運営者の公開前プレビューを頼む（SEASON-28）。切り替えは応答の preview で決める。
	 * requestRefresh はプレビューの総評・流行語大賞の作り直しを頼む。最初の取得で1回だけ送り、URL から消す。
	 */
	let {
		did,
		demo,
		requestPreview = false,
		requestRefresh = false,
	}: {
		did: string;
		demo?: WrappedView;
		requestPreview?: boolean;
		requestRefresh?: boolean;
	} = $props();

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

	// 仮生成を聞き直し始めた時刻と、聞き直しを諦めたか（SEASON-28）。
	let pollStartedAt = 0;
	let pollStopped = $state(false);

	$effect(() => {
		if (demo) return;
		let active = true;
		view = undefined;
		loading = true;
		error = '';
		needsAuth = false;
		pollStopped = false;
		// 作り直しは最初の1回だけ。送ったら URL から消し、再読み込みや聞き直しで作り直さない。
		const refresh = untrack(() => requestPreview && requestRefresh);
		if (refresh) replaceState(withoutPreviewRefresh(page.url), page.state);
		getWrapped(did, year, 'required', { preview: requestPreview, refresh })
			.then((result) => {
				if (!active) return;
				view = result;
				pollStartedAt = Date.now();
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

	// プレビューの仮生成が書き終わるまで聞き直す（SEASON-28）。聞き直しは refresh を付けないので、
	// サーバーは同じ生成を待つだけで作り直さない。書けた・書けなかった・聞けなかったら止める。
	$effect(() => {
		if (demo || pollStopped || !wrappedPreviewGenerating(view)) return;
		if (Date.now() - pollStartedAt > WRAPPED_PREVIEW_POLL_LIMIT_MS) {
			pollStopped = true;
			return;
		}
		let active = true;
		const timer = setTimeout(() => {
			getWrapped(did, year, 'required', { preview: true })
				.then((result) => {
					if (active) view = result;
				})
				.catch(() => {
					if (active) pollStopped = true;
				});
		}, WRAPPED_PREVIEW_POLL_MS);
		return () => {
			active = false;
			clearTimeout(timer);
		};
	});

	const generation = $derived(previewing ? view?.previewGeneration : undefined);
	const generatedAt = $derived(formatPreviewGeneratedAt(generation?.generatedAt, dateLocale()));
	const generationMessage = $derived.by(() => {
		if (!generation) return '';
		if (generation.state === 'generating') {
			if (pollStopped) return m.wrappedPreviewPollStopped();
			return generatedAt
				? m.wrappedPreviewRegenerating({ at: generatedAt })
				: m.wrappedPreviewGenerating();
		}
		if (generation.state === 'ready') return m.wrappedPreviewReady({ at: generatedAt });
		return m.wrappedPreviewFailed();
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
		{#if generation}
			<div class="preview-generation" data-state={generation.state} role="status">
				{#if generation.state === 'generating' && !pollStopped}
					<Spinner size="sm" inline decorative />
				{/if}
				<p>{generationMessage}</p>
			</div>
		{/if}
		{#if !previewing}
			<section class="share">
				{#if view.shared}
					<p class="share-note">{m.wrappedSharedNote()}</p>
					<ShareActions
						kind="wrapped"
						url={shareUrl}
						text={m.wrappedShareText({ name: view.actor.displayName, year: view.year })}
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
	.preview-generation {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.6rem 0.85rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-m, 12px);
		background: var(--bg-raised);
		font-size: 0.85rem;
		line-height: 1.6;
	}
	.preview-generation p {
		margin: 0;
	}
	.preview-generation[data-state='failed'] {
		border-color: var(--danger);
	}
</style>
