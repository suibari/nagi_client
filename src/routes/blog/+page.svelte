<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount, untrack } from 'svelte';
	import { optimisticPosts } from '$lib/feed/optimistic-posts.svelte';
	import { startVisiblePolling } from '$lib/polling';
	import { postedSignal } from '$lib/feed/posted-signal.svelte';
	import { afterNavigate } from '$app/navigation';
	import BlogCard from '$lib/components/BlogCard.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import {
		fetchBlogDirectory,
		visibleBlogItems,
		type BlogDirectory,
		type BlogDirectoryItem,
	} from '$lib/blog/directory';
	import { mutes } from '$lib/mute/mutes.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { fetchCachedBlogTranslations } from '$lib/blog/directoryTranslations';
	import { languagePreferences } from '$lib/i18n/languagePreferences.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import {
		BLOG_LATEST_ID,
		blogAuthors,
		blogFilterHref,
		blogResultsHref,
		blogShelves,
		blogTagKey,
		blogTagSummaries,
		filterBlogItems,
		type BlogFilter,
	} from '$lib/blog/shelves';

	let { data } = $props();
	// svelte-ignore state_referenced_locally -- prerender seed; onMount enriches it with document tags
	let directory = $state<BlogDirectory>({ items: data.seed });
	let items = $derived(visibleBlogItems(directory));
	let loading = $state(false);
	let error = $state('');
	let selectedTag = $state('');
	let selectedAuthor = $state('');
	afterNavigate(({ to }) => {
		selectedTag = (to?.url.searchParams.get('tag') ?? '').trim().replace(/^[#＃]+/, '');
		selectedAuthor = (to?.url.searchParams.get('author') ?? '').trim();
	});
	let filter = $derived<BlogFilter>({
		...(selectedTag ? { tag: selectedTag } : {}),
		...(selectedAuthor ? { author: selectedAuthor } : {}),
	});
	let mergedItems = $derived([
		...optimisticPosts.blogs.filter((pending) => !items.some((item) => item.uri === pending.uri)),
		...items,
	]);
	$effect(() => {
		if (postedSignal.count) untrack(() => void load(true));
	});
	// タグの無い記事は一覧に載せないが、著者には数える（BLOG-08）。
	let tags = $derived(blogTagSummaries(mergedItems));
	let authors = $derived(blogAuthors(mergedItems));
	// 棚・著者・タグは絞り込みに関わらず全記事から作り、絞り込みは新着一覧だけに効かせる（BLOG-08）。
	let shelves = $derived(blogShelves(mergedItems));
	let visibleItems = $derived(filterBlogItems(mergedItems, filter));
	let selectedTagKey = $derived(selectedTag ? blogTagKey(selectedTag) : '');
	let tagsOpen = $state(false);
	$effect(() => {
		if (selectedTag) tagsOpen = true;
	});

	// カードの自動翻訳。キャッシュ済みの訳だけを引く（理由は fetchCachedBlogTranslations）。
	// 記事の言語は一覧に載らないので、原文と同じ言語の訳はそもそもキャッシュに無いことに任せる。
	let translationTarget = $derived(languagePreferences.translationLanguage);
	// 再読込で同じ並びが返ってきたときに引き直さないよう、URI の並びを文字列で持つ。
	let translatableUris = $derived(
		languagePreferences.autoTranslate
			? items
					.filter((item) => !item.optimisticState)
					.map((item) => item.uri)
					.join('\n')
			: '',
	);
	let translations = $state<{ target: string; texts: Map<string, string> }>();
	$effect(() => {
		const uris = translatableUris ? translatableUris.split('\n') : [];
		const target = translationTarget;
		if (!uris.length) return;
		const controller = new AbortController();
		fetchCachedBlogTranslations(uris, target, controller.signal)
			.then((texts) => {
				if (!controller.signal.aborted) translations = { target, texts };
			})
			.catch(() => undefined);
		return () => controller.abort();
	});
	const translationOf = (item: BlogDirectoryItem) =>
		languagePreferences.autoTranslate && translations?.target === translationTarget
			? translations.texts.get(item.uri)
			: undefined;

	async function load(refresh = false) {
		loading = !mergedItems.length;
		error = '';
		try {
			directory = await fetchBlogDirectory({ refresh });
			const indexed = new Set(directory.items.map((item) => item.uri));
			optimisticPosts.blogs = optimisticPosts.blogs.filter((item) => !indexed.has(item.uri));
		} catch (cause) {
			error = cause instanceof Error ? cause.message : m.loadFailed();
		} finally {
			loading = false;
		}
	}

	// ログインの復元やミュートの変更のあとは、本人向けの一覧を取り直す。
	$effect(() => {
		void $session?.did;
		void mutes.version;
		untrack(() => void load());
	});
	onMount(() => {
		return startVisiblePolling(() => void load(true), 10_000, {
			when: () => optimisticPosts.blogs.some((item) => item.optimisticState === 'indexing'),
		});
	});
</script>

<section class="blog-directory">
	<PageHeader title={m.blogTitle()} description={m.blogIntro()}>
		{#snippet actions()}
			<!-- 未サインインなら執筆ページがログインへ送る。 -->
			<Button variant="primary" href="/write">{m.blogWrite()}</Button>
		{/snippet}
	</PageHeader>

	{#if shelves.length}
		<section class="blog-shelves" aria-labelledby="blog-shelves-heading">
			<h2 id="blog-shelves-heading" class="blog-section-heading">{m.blogShelvesHeading()}</h2>
			{#each shelves as shelf (shelf.key)}
				<section class="blog-shelf" aria-labelledby={`blog-shelf-${shelf.key}`}>
					<header class="blog-shelf-header">
						<h3 id={`blog-shelf-${shelf.key}`}>#{shelf.tag}</h3>
						<span class="blog-count">{m.blogPostCount({ count: shelf.count })}</span>
						<a class="blog-shelf-more" href={blogResultsHref({ tag: shelf.tag })}
							>{m.blogShelfMore()}<Icon name="chevron" size={16} /></a
						>
					</header>
					<div class="blog-shelf-items">
						{#each shelf.items as item (item.optimisticKey ?? item.uri)}
							<BlogCard
								{item}
								variant="shelf"
								translatedText={translationOf(item)}
								translatedLang={translationTarget}
							/>
						{/each}
					</div>
				</section>
			{/each}
		</section>
	{/if}

	{#if authors.length}
		<div class="blog-authors">
			<span id="blog-authors-label" class="blog-filter-label">{m.blogAuthors()}</span>
			<!-- 先頭へ戻すと変わらない棚だけが見え、入れ替わった結果が見えないため位置を保つ。 -->
			<nav aria-labelledby="blog-authors-label" data-sveltekit-noscroll>
				<a
					class="blog-chip"
					href={blogFilterHref(filter, { author: '' })}
					class:active={!selectedAuthor}>{m.blogAll()}</a
				>
				{#each authors as { author, count } (author.did)}
					<a
						class="blog-chip blog-author-chip"
						href={blogFilterHref(filter, { author: author.did })}
						class:active={author.did === selectedAuthor}
						aria-current={author.did === selectedAuthor ? 'true' : undefined}
					>
						{#if author.avatar}<Avatar actor={author} size="small" />{/if}
						<span class="blog-chip-label">{author.displayName ?? author.handle}</span>
						<span class="blog-count">{m.blogPostCount({ count })}</span>
					</a>
				{/each}
			</nav>
		</div>
	{/if}

	{#if tags.length}
		<details class="blog-tag-filter" bind:open={tagsOpen}>
			<summary>{m.blogTagFilterHeading()}<Icon name="chevronDown" size={16} /></summary>
			<nav aria-label={m.blogTags()} data-sveltekit-noscroll>
				<a class="blog-chip" href={blogFilterHref(filter, { tag: '' })} class:active={!selectedTag}
					>{m.blogAll()}</a
				>
				{#each tags as tag (tag.key)}
					<a
						class="blog-chip"
						href={blogFilterHref(filter, { tag: tag.tag })}
						class:active={tag.key === selectedTagKey}
						aria-current={tag.key === selectedTagKey ? 'true' : undefined}
						><span class="blog-chip-label">#{tag.tag}</span>
						<span class="blog-count">{m.blogPostCount({ count: tag.count })}</span></a
					>
				{/each}
			</nav>
		</details>
	{/if}

	<h2 id={BLOG_LATEST_ID} class="blog-section-heading blog-latest-heading">{m.blogLatest()}</h2>
	{#if loading && !visibleItems.length}
		<Spinner label={m.feedWaiting()} />
	{:else if error && !visibleItems.length}
		<div class="state error">
			{error}<button
				class="icon-action"
				aria-label={m.retry()}
				title={m.retry()}
				onclick={() => void load(true)}><Icon name="refresh" size={18} /></button
			>
		</div>
	{:else if !visibleItems.length}
		<div class="state">
			{selectedAuthor
				? m.blogFilterEmpty()
				: selectedTag
					? m.blogTagEmpty({ tag: selectedTag })
					: m.blogEmpty()}
		</div>
	{:else}
		<div class="blog-list">
			{#each visibleItems as item (item.optimisticKey ?? item.uri)}
				<BlogCard {item} translatedText={translationOf(item)} translatedLang={translationTarget} />
			{/each}
		</div>
	{/if}
</section>
