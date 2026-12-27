<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { getPositiveNews, searchNewsByQuery } from '$lib/api/appview';
	import type { ActorView, NewsView } from '$lib/api/types';
	import NewsCard from '$lib/news/NewsCard.svelte';
	import NewsLanguageNote from '$lib/news/NewsLanguageNote.svelte';
	import NewsSubmissionDialog from '$lib/news/NewsSubmissionDialog.svelte';
	import NewsCategoryTabs from '$lib/news/NewsCategoryTabs.svelte';
	import InfiniteScroll from '$lib/components/InfiniteScroll.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { i18n, m, localeReady, stableDayHeading } from '$lib/i18n/i18n.svelte';
	import { byNewestFirst } from '$lib/news/order';
	import { pickTodayNews } from '$lib/news/selection';
	import { newsCategories, type NewsCategoryId } from '$lib/news/categories';
	import {
		newsDayHeading,
		newsDayLabel,
		newsDayOf,
		newsDayPath,
		shiftNewsDay,
		todayNewsDay,
	} from '$lib/news/day';
	import { openNewsUnreadView } from '$lib/news/unread.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { syncPreferences } from '$lib/preferences/sync.svelte';
	import type { UnreadView } from '$lib/unread/watermark.svelte';
	import { newsRkey } from '$lib/news/indexable';

	// プリレンダで焼いた1ページ目。クローラと初回表示はこれを読む。
	// ハイドレーション後は下の $effect が getPositiveNews で取り直す
	// （リアクション・ミュート・未読はビューアごとに違うため）。
	let { data } = $props();
	const categories = newsCategories;
	let activeCategory = $state<NewsCategoryId>('all');
	// data.seed は「初期値としてだけ」取り込む。以降はカテゴリ切り替えと
	// ハイドレーション後の再取得が items を置き換えるので、派生にはしない。
	// svelte-ignore state_referenced_locally
	let items = $state<NewsView[]>(data.seed),
		// svelte-ignore state_referenced_locally
		botActor = $state<ActorView | undefined>(data.seedBotActor),
		cursor = $state<string>(),
		hasMore = $state(false),
		loading = $state(false),
		error = $state(''),
		loadedLang = $state<string>();
	let submissionOpen = $state(false);
	let loadVersion = 0;
	// 既読基準は画面を開いた時点で凍結する。既読化しても表示中のマークは消えない。
	// 既読はアカウント同期＝DID ごとなので、OAuth の復元が終わるまで凍結を待つ。
	let unreadView = $state<UnreadView>();
	// 「今日のおすすめ」の候補。「すべて」の1ページ目だけを見る（NEWS-01）。
	// svelte-ignore state_referenced_locally
	let firstPage = $state<NewsView[]>(data.seed);
	let todayPick = $derived(
		activeCategory === 'all' ? pickTodayNews(firstPage, unreadView) : undefined,
	);
	async function load(reset = false) {
		if (loading && !reset) return;
		const version = reset ? ++loadVersion : loadVersion;
		const category = categories.find((candidate) => candidate.id === activeCategory)!;
		const locale = i18n.locale;
		loading = true;
		error = '';
		try {
			const page = category.query
				? await searchNewsByQuery(category.query, locale, reset ? undefined : cursor)
				: await getPositiveNews(locale, reset ? undefined : cursor);
			if (version !== loadVersion) return;
			items = byNewestFirst(reset ? page.items : [...items, ...page.items]);
			if (reset) firstPage = category.id === 'all' ? page.items : [];
			botActor = page.botActor ?? botActor;
			cursor = page.cursor;
			hasMore = page.hasMore;
			loadedLang = locale;
			if (reset && category.id === 'all') unreadView?.advance(page.items[0]);
		} catch (e) {
			if (version !== loadVersion) return;
			error = e instanceof Error ? e.message : m.loadFailed();
		} finally {
			if (version === loadVersion) loading = false;
		}
	}
	function selectCategory(category: NewsCategoryId) {
		if (category === activeCategory) return;
		activeCategory = category;
		items = [];
		firstPage = [];
		cursor = undefined;
		hasMore = false;
		void load(true);
	}
	let readyFor = $state<string | undefined>();
	async function initialize(key: string, did: string | undefined) {
		await syncPreferences(did);
		if (readyFor !== key) return;
		unreadView = openNewsUnreadView(did);
		void load(true);
	}
	$effect(() => {
		if (!$oauthReady) return;
		const did = $session?.did;
		const key = did ?? 'guest';
		if (readyFor === key) return;
		readyFor = key;
		unreadView = undefined;
		void initialize(key, did);
	});
	$effect(() => {
		const lang = i18n.locale;
		if (loadedLang && loadedLang !== lang) void load(true);
	});
	// 連続する同日をひとまとめにして日付見出しを出す。区切りは JST の暦日（NEWS-01）で、
	// 見出しはその日の日付別ページへのリンクにする。items は常に日付降順なので見出しは重複しない。
	let grouped = $derived.by(() => {
		// マウント前は絶対日付で描く。「今日 / 昨日」はビルド日で固まってしまうため。
		const ready = localeReady();
		const today = ready ? todayNewsDay() : undefined;
		let lastKey: string | undefined;
		return items.map((news) => {
			const key = newsDayOf(news);
			if (!key || key === lastKey) return { news, heading: undefined };
			lastKey = key;
			return {
				news,
				heading: {
					day: key,
					label: today
						? newsDayHeading(key, today)
						: stableDayHeading(news.createdAt || news.indexedAt),
					title: m.newsDayLinkTitle({ date: today ? newsDayLabel(key, today) : key }),
				},
			};
		});
	});
	// 続きが無くなったら、最後に表示した日の前日へ進めるようにする。
	let olderDay = $derived.by(() => {
		const last = items.at(-1);
		const day = last && newsDayOf(last);
		return day ? shiftNewsDay(day, -1) : undefined;
	});
	function openSubmission() {
		if (!$session) {
			location.href = '/login';
			return;
		}
		submissionOpen = true;
	}
</script>

<PageHeader title={m.navNews()} description={m.newsIntro()}>
	{#snippet actions()}
		<Button variant="primary" type="button" onclick={openSubmission}>{m.newsAdd()}</Button>
	{/snippet}
</PageHeader>
<NewsLanguageNote />
<NewsCategoryTabs active={activeCategory} onselect={selectCategory} />
<section class="news-feed" aria-busy={loading}>
	{#if loading && !items.length}<Spinner />
	{:else if error && !items.length}<div class="state error">
			{error}<button class="icon-action" onclick={() => load(true)} aria-label={m.retry()}
				><Icon name="refresh" size={18} /></button
			>
		</div>
	{:else if !items.length}<div class="state">{m.newsEmpty()}</div>
	{:else}{#if todayPick}<section class="news-today" aria-labelledby="news-today-heading">
				<h2 id="news-today-heading" class="news-today-heading">
					{m.newsTodayPick()}<span>{m.newsTodayPickNote()}</span>
				</h2>
				<NewsCard
					news={todayPick}
					{botActor}
					compact
					featured
					clampTitle={false}
					permalink={`/news/${newsRkey(todayPick.uri)}`}
				/>
			</section>{/if}{#each grouped as { news, heading } (news.uri)}{#if heading}<h2
					class="news-date"
				>
					<a href={newsDayPath(heading.day, activeCategory)} title={heading.title}
						>{heading.label}<Icon name="chevron" size={14} /></a
					>
				</h2>{/if}<NewsCard
				{news}
				{botActor}
				compact
				unread={unreadView?.isUnread(news) ?? false}
				clampTitle={false}
				permalink={`/news/${newsRkey(news.uri)}`}
			/>{/each}<InfiniteScroll
			{hasMore}
			{loading}
			{error}
			onload={() => load()}
		/>{#if !hasMore && !loading && olderDay}<a
				class="news-older"
				href={newsDayPath(olderDay, activeCategory)}
				>{m.newsOlder({ date: localeReady() ? newsDayLabel(olderDay) : olderDay })}<Icon
					name="chevron"
					size={16}
				/></a
			>{/if}{/if}
</section>
{#if submissionOpen}<NewsSubmissionDialog
		{botActor}
		onclose={() => (submissionOpen = false)}
		onapproved={() => void load(true)}
	/>{/if}

<style>
	.news-feed {
		display: grid;
		gap: 4px;
	}
	.news-date {
		margin: 12px 0 0;
		font-size: 13px;
		font-weight: 500;
		color: var(--text-muted);
	}
	.news-date:first-child {
		margin-block-start: 0;
	}
	.news-date a {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		color: inherit;
		text-decoration: none;
	}
	.news-date a:hover,
	.news-date a:focus-visible {
		color: var(--accent-strong);
		text-decoration: underline;
	}
	.news-today {
		padding: 12px 16px 4px;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--bg-raised);
	}
	.news-today-heading {
		display: flex;
		align-items: baseline;
		gap: 8px;
		margin: 0;
		color: var(--accent-strong);
		font-size: 14px;
		font-weight: 700;
	}
	.news-today-heading span {
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 500;
	}
	.news-older {
		display: inline-flex;
		align-items: center;
		justify-self: center;
		gap: 4px;
		margin-block: 8px 16px;
		padding: 8px 14px;
		border: 1px solid var(--line);
		border-radius: 999px;
		color: var(--text);
		font-size: 14px;
		font-weight: 500;
		text-decoration: none;
	}
	.news-older:hover,
	.news-older:focus-visible {
		border-color: var(--accent);
		color: var(--accent-strong);
	}
</style>
