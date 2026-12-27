<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import { getNewsItem, getNewsQuotes, getSimilarNews } from '$lib/api/appview';
	import type { ActorView, FeedItem, NewsView } from '$lib/api/types';
	import GuestHero from '$lib/components/GuestHero.svelte';
	import PageShare from '$lib/components/share/PageShare.svelte';
	import { nagiPageUrl } from '$lib/share/share';
	import NewsCard from '$lib/news/NewsCard.svelte';
	import NewsLanguageNote from '$lib/news/NewsLanguageNote.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import ThreadUnit from '$lib/components/ThreadUnit.svelte';
	import { postedSignal } from '$lib/feed/posted-signal.svelte';
	import { i18n, m } from '$lib/i18n/i18n.svelte';
	import { safeNewsImageUrl } from '$lib/news/image';
	import { newsRkey } from '$lib/news/indexable';
	import { newsDayLabel, newsDayOf, newsDayPath, shiftNewsDay, todayNewsDay } from '$lib/news/day';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { seoOverride } from '$lib/seo/localized.svelte';
	import { page } from '$app/state';
	import { untrack } from 'svelte';

	let { data } = $props();

	// 静的HTMLは日本語で焼くので、表示言語が日本語でなければ取り直す（英訳が無ければ日本語が返る）。
	let localized = $state<{ uri: string; locale: string; news: NewsView; botActor?: ActorView }>();
	$effect(() => {
		const uri = data.news.uri;
		const locale = i18n.locale;
		if (locale === 'ja' || (localized?.uri === uri && localized.locale === locale)) return;
		void getNewsItem(newsRkey(uri), locale)
			.then((item) => {
				if (data.news.uri === uri && i18n.locale === locale)
					localized = { uri, locale, news: item.news, botActor: item.botActor };
			})
			.catch(() => {
				// 取り直せなければ日本語の静的な内容のまま出す。
			});
	});
	const current = $derived(
		localized?.uri === data.news.uri && localized.locale === i18n.locale ? localized : undefined,
	);
	const news = $derived(current?.news ?? data.news);
	const botActor = $derived(current?.botActor ?? data.botActor);
	$effect(() => {
		const path = page.url.pathname;
		if (!current) return;
		seoOverride.set({
			path,
			title: { key: 'seoNewsArticleTitle', values: { title: current.news.title } },
			description: current.news.botComment || current.news.title,
		});
		return () => seoOverride.clear(path);
	});

	/**
	 * 外からこのページへ直接来た人のための動線。記事1本で離脱させず、
	 * Nagi の中でこの話題がどう受け止められたか（みんなのコメント）と、
	 * 次に読める記事（似ているニュース）を記事の下に並べる。
	 * どちらもビューアごとに違う（ミュート・こっそり・年齢）ので、プリレンダせずに
	 * ハイドレーション後に取りに行く。
	 */
	let quotes = $state<FeedItem[]>([]);
	let quotesBotActor = $state<ActorView>();
	let quotesCursor = $state<string>();
	let quotesHasMore = $state(false);
	let quotesLoading = $state(true);
	let quotesError = $state('');
	let similar = $state<NewsView[]>([]);
	let loadedFor = '';

	const message = (cause: unknown) => (cause instanceof Error ? cause.message : m.loadFailed());

	// このページに並ぶのはこのニュースを引用した投稿だけなので、各投稿の引用カードは畳む。
	const withoutQuote = (item: FeedItem): FeedItem => ({ ...item, quote: undefined });

	async function loadQuotes(uri: string, more = false) {
		quotesLoading = true;
		quotesError = '';
		try {
			const page = await getNewsQuotes(uri, more ? quotesCursor : undefined);
			if (loadedFor !== uri) return;
			quotes = more ? [...quotes, ...page.items] : page.items;
			quotesBotActor = page.botActor ?? quotesBotActor;
			quotesCursor = page.cursor;
			quotesHasMore = page.hasMore;
		} catch (cause) {
			if (loadedFor === uri) quotesError = message(cause);
		} finally {
			if (loadedFor === uri) quotesLoading = false;
		}
	}

	async function loadSimilar(uri: string) {
		try {
			const page = await getSimilarNews(newsRkey(uri), i18n.locale);
			if (loadedFor === uri) similar = page.items;
		} catch {
			// 補助的な欄なので、取れなければ出さないだけにする。
			if (loadedFor === uri) similar = [];
		}
	}

	// 似ているニュースから別の記事へ移るとコンポーネントが使い回されるので、記事ごとに取り直す。
	$effect(() => {
		const uri = data.news.uri;
		if (!$oauthReady || loadedFor === uri) return;
		loadedFor = uri;
		quotes = [];
		similar = [];
		quotesCursor = undefined;
		quotesHasMore = false;
		void loadQuotes(uri);
		void loadSimilar(uri);
	});

	// 記事の日（JST）と前日・翌日の日付別ページ（NEWS-10）。翌日は今日より先なら出さない。
	const day = $derived(newsDayOf(data.news));
	const dayLinks = $derived.by(() => {
		if (!day) return undefined;
		const today = todayNewsDay();
		const next = shiftNewsDay(day, 1);
		return {
			day: { href: newsDayPath(day), label: m.newsDayTitle({ date: newsDayLabel(day, today) }) },
			prev: { href: newsDayPath(shiftNewsDay(day, -1)), label: m.newsDayPrev() },
			next: next <= today ? { href: newsDayPath(next), label: m.newsDayNext() } : undefined,
		};
	});

	// プリレンダHTMLには紹介を残し、認証確認中は GuestHero の CSS で隠す。
	const showHero = $derived(!$session);

	// ここからコメントしたら、その場で一覧に出す。
	let seenPosted = untrack(() => postedSignal.count);
	$effect(() => {
		if (postedSignal.count === seenPosted) return;
		seenPosted = postedSignal.count;
		if (loadedFor) void loadQuotes(loadedFor);
	});
</script>

<a class="news-back" href="/news"
	><span class="news-back-icon" aria-hidden="true"><Icon name="chevron" size={16} /></span
	>{m.newsBackToList()}</a
>
<NewsLanguageNote />
<article class="news-permalink">
	<NewsCard {news} {botActor} showImage fullComment clampTitle={false} />
</article>
{#if showHero}
	<GuestHero />
{/if}
<!-- NEWS-12: 外部記事ではなくNagiのニュースページを共有する。 -->
<PageShare
	heading={m.shareNewsHeading()}
	url={nagiPageUrl(`/news/${newsRkey(data.news.uri)}`)}
	text={news.title}
	kind="news"
/>

<section class="news-related" aria-labelledby="news-quotes-heading">
	<h2 id="news-quotes-heading">{m.newsQuotesHeading()}</h2>
	{#if quotes.length}
		<div class="news-quotes">
			{#each quotes as item (item.uri)}
				<div class="news-quote-item">
					<ThreadUnit
						item={withoutQuote(item)}
						botActor={quotesBotActor ?? data.botActor}
						onposted={() => loadQuotes(data.news.uri)}
					/>
				</div>
			{/each}
		</div>
	{/if}
	{#if quotesLoading}
		<Spinner />
	{:else if quotesError}
		<p class="news-related-state error" role="alert">{quotesError}</p>
	{:else if !quotes.length}
		<p class="news-related-state">{m.newsQuotesEmpty()}</p>
	{:else if quotesHasMore}
		<Button
			variant="secondary"
			class="news-quotes-more"
			type="button"
			onclick={() => loadQuotes(data.news.uri, true)}>{m.loadMore()}</Button
		>
	{/if}
</section>

{#if similar.length}
	<section class="news-related" aria-labelledby="news-similar-heading">
		<h2 id="news-similar-heading">{m.newsSimilarHeading()}</h2>
		<ul class="news-similar">
			{#each similar as item (item.uri)}
				{@const image = safeNewsImageUrl(item.image)}
				<li>
					<a href={`/news/${newsRkey(item.uri)}`}>
						{#if image}<img
								src={image}
								alt=""
								loading="lazy"
								decoding="async"
								referrerpolicy="no-referrer"
							/>{/if}
						<span class="news-similar-text">
							<span class="news-similar-title">{item.title}</span>
							{#if item.sourceName}<span class="news-similar-source">{item.sourceName}</span>{/if}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>
{/if}

{#if dayLinks}
	<nav class="news-day-links" aria-label={dayLinks.day.label}>
		<a class="news-day-link prev" href={dayLinks.prev.href}
			><span class="news-back-icon" aria-hidden="true"><Icon name="chevron" size={16} /></span
			>{dayLinks.prev.label}</a
		>
		<a class="news-day-link day" href={dayLinks.day.href}>{dayLinks.day.label}</a>
		{#if dayLinks.next}<a class="news-day-link next" href={dayLinks.next.href}
				>{dayLinks.next.label}<Icon name="chevron" size={16} /></a
			>{/if}
	</nav>
{/if}

<style>
	.news-back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-block-end: 12px;
		color: var(--text-muted);
		font-size: 14px;
		font-weight: 500;
		text-decoration: none;
	}
	.news-back:hover,
	.news-back:focus-visible {
		color: var(--accent-strong);
	}
	.news-back-icon {
		display: inline-grid;
		transform: rotate(180deg);
	}
	.news-permalink {
		display: grid;
		gap: 12px;
	}
	.news-permalink + :global(.hero) {
		margin-block-start: 16px;
	}
	.news-related {
		margin-block-start: 24px;
		min-inline-size: 0;
	}
	.news-related h2 {
		margin: 0 0 8px;
		padding-block-end: 8px;
		border-block-end: 1px solid var(--line);
		color: var(--text-strong);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.04em;
	}
	.news-related-state {
		margin: 0;
		padding: 12px 4px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.55;
	}
	.news-related-state.error {
		color: var(--danger);
	}
	.news-quote-item {
		min-inline-size: 0;
		padding: 10px 4px;
	}
	.news-quote-item + .news-quote-item {
		border-block-start: 1px solid var(--panel-divider);
	}
	.news-quote-item :global(> .thread-unit) {
		background: transparent;
		border-radius: 0;
	}
	:global(.news-quotes-more) {
		display: flex;
		margin: 8px auto 0;
	}
	.news-similar {
		display: grid;
		gap: 4px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.news-similar a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-inline-size: 0;
		padding: 8px 4px;
		border-radius: var(--r-md);
		color: inherit;
		text-decoration: none;
	}
	.news-similar a:hover,
	.news-similar a:focus-visible {
		background: var(--surface-soft);
	}
	.news-similar img {
		flex: 0 0 auto;
		inline-size: 96px;
		aspect-ratio: 1.91 / 1;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		object-fit: cover;
		background: var(--surface-soft);
	}
	.news-similar-text {
		display: grid;
		gap: 2px;
		min-inline-size: 0;
	}
	.news-similar-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-size: 0.92rem;
		font-weight: 700;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}
	.news-day-links {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		margin-block-start: 24px;
		padding-block-start: 16px;
		border-block-start: 1px solid var(--line);
	}
	.news-day-link {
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
	.news-day-link.day {
		margin-inline: auto;
	}
	.news-day-link:hover,
	.news-day-link:focus-visible {
		border-color: var(--accent);
		color: var(--accent-strong);
	}
	.news-similar-source {
		color: var(--text-muted);
		font-size: 0.78rem;
		overflow-wrap: anywhere;
	}
</style>
