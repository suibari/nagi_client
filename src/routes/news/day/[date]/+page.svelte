<script lang="ts">
	import { page } from '$app/state';
	import { getNewsByDay } from '$lib/api/appview';
	import type { ActorView, NewsView } from '$lib/api/types';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import NewsCard from '$lib/news/NewsCard.svelte';
	import NewsCategoryTabs from '$lib/news/NewsCategoryTabs.svelte';
	import { newsCategoryById } from '$lib/news/categories';
	import { isNewsDay, newsDayLabel, newsDayPath, shiftNewsDay, todayNewsDay } from '$lib/news/day';
	import { newsRkey } from '$lib/news/indexable';
	import { byNewestFirst } from '$lib/news/order';
	import { openNewsUnreadView } from '$lib/news/unread.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import type { UnreadView } from '$lib/unread/watermark.svelte';

	// 日付別のニュース（NEWS-09）。SEO 情報を返さないので layout が noindex を出す。
	const today = todayNewsDay();
	let day = $derived(page.params.date ?? '');
	let category = $derived(newsCategoryById(page.url.searchParams.get('category')).id);
	let valid = $derived(isNewsDay(day) && day <= today);
	let label = $derived(valid ? newsDayLabel(day, today) : day);
	let prevDay = $derived(valid ? shiftNewsDay(day, -1) : undefined);
	let nextDay = $derived(valid && day < today ? shiftNewsDay(day, 1) : undefined);

	let items = $state<NewsView[]>([]);
	let botActor = $state<ActorView>();
	let loading = $state(false);
	let error = $state('');
	// 既読は進めない（NEWS-02）。未読マークの表示にだけ使う。
	let unreadView = $state<UnreadView>();
	let request = 0;

	async function load(date: string, categoryId: string, lang: 'ja' | 'en') {
		const id = ++request;
		loading = true;
		error = '';
		try {
			const result = await getNewsByDay(date, lang, categoryId);
			if (id !== request) return;
			items = byNewestFirst(result.items);
			botActor = result.botActor ?? botActor;
		} catch (cause) {
			if (id !== request) return;
			items = [];
			error = cause instanceof Error ? cause.message : m.loadFailed();
		} finally {
			if (id === request) loading = false;
		}
	}

	$effect(() => {
		if (!$oauthReady) return;
		unreadView = openNewsUnreadView($session?.did);
	});
	$effect(() => {
		if (!$oauthReady || !valid) return;
		items = [];
		void load(day, category, i18n.locale);
	});
</script>

<PageHeader
	title={m.newsDayTitle({ date: label })}
	back={{ href: '/news', label: m.newsBackToList() }}
/>
{#if valid}
	<nav class="news-day-nav" aria-label={m.newsDayTitle({ date: label })}>
		{#if prevDay}<a class="news-day-step prev" href={newsDayPath(prevDay, category)}
				><span class="news-back-icon" aria-hidden="true"><Icon name="chevron" size={16} /></span
				>{m.newsDayPrev()}</a
			>{/if}
		{#if nextDay}<a class="news-day-step next" href={newsDayPath(nextDay, category)}
				>{m.newsDayNext()}<Icon name="chevron" size={16} /></a
			>{/if}
	</nav>
	<NewsCategoryTabs active={category} href={(id) => newsDayPath(day, id)} />
	<section class="news-feed" aria-busy={loading}>
		{#if loading && !items.length}<Spinner />
		{:else if error}<div class="state error" role="alert">
				{error}<button
					class="icon-action"
					onclick={() => load(day, category, i18n.locale)}
					aria-label={m.retry()}><Icon name="refresh" size={18} /></button
				>
			</div>
		{:else if !items.length}<div class="state">{m.newsDayEmpty()}</div>
		{:else}{#each items as news (news.uri)}<NewsCard
					{news}
					{botActor}
					compact
					unread={unreadView?.isUnread(news) ?? false}
					clampTitle={false}
					permalink={`/news/${newsRkey(news.uri)}`}
				/>{/each}{/if}
	</section>
{:else}
	<div class="state">{m.newsDayInvalid()}</div>
{/if}

<style>
	.news-back-icon {
		display: inline-grid;
		transform: rotate(180deg);
	}
	.news-day-nav {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin-block-end: 8px;
	}
	.news-day-step {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 6px 12px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--text);
		font-size: 14px;
		font-weight: 500;
		text-decoration: none;
	}
	.news-day-step.next {
		margin-inline-start: auto;
	}
	.news-day-step:hover,
	.news-day-step:focus-visible {
		border-color: var(--accent);
		color: var(--accent-strong);
	}
	.news-feed {
		display: grid;
		gap: 4px;
	}
</style>
