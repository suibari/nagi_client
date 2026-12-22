<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { getThread, APPVIEW_URL } from '$lib/api/appview';
	import type { Facet, ReactionView, ThreadView } from '$lib/api/types';
	import RichText from '$lib/components/RichText.svelte';
	import AvatarLink from '$lib/components/AvatarLink.svelte';
	import ReactionBar from '$lib/components/ReactionBar.svelte';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import ImageGallery from '$lib/components/ImageGallery.svelte';
	import LinkCard from '$lib/components/LinkCard.svelte';
	import GuestHero from '$lib/components/GuestHero.svelte';
	import PageShare from '$lib/components/share/PageShare.svelte';
	import { nagiPageUrl, withShareLang } from '$lib/share/share';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { splitArticleText } from '$lib/blog/articleText';
	import { articleMedia } from '$lib/blog/articleMedia';
	import { isTranslationCandidate, postTranslations } from '$lib/i18n/postTranslations.svelte';
	import { reapplyTranslationFacets } from '$lib/i18n/translationFacets';
	import { languageName, languagePreferences } from '$lib/i18n/languagePreferences.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import { savedArticles } from '$lib/blog/saved-articles.svelte';
	import { optimisticPosts } from '$lib/feed/optimistic-posts.svelte';
	import { followPostedScroll } from '$lib/feed/post-follow.svelte';
	import { replyDepths, replyIndent } from '$lib/thread/replyIndent';
	import { m, dateLocale, i18n } from '$lib/i18n/i18n.svelte';
	import { fetchBlogDirectory, visibleBlogItems } from '$lib/blog/directory';
	import { blogPath } from '$lib/blog/indexable';
	import { mutes } from '$lib/mute/mutes.svelte';
	import {
		blogArticleLinks,
		blogResultsHref,
		type BlogArticleLinks,
		type BlogLinkItem,
	} from '$lib/blog/shelves';

	let { data } = $props();
	// プリレンダHTMLには紹介を残し、認証確認中は GuestHero の CSS で隠す。
	const showHero = $derived(!$session);
	// svelte-ignore state_referenced_locally -- prerender snapshot; onMount refreshes viewer-specific state
	let thread = $state<ThreadView | undefined>(data.thread);
	let error = $state('');
	let bottomPickerOpen = $state(false);
	let bottomReactionButton = $state<HTMLElement>();
	let reactionHoldUntil = 0;
	let refreshVersion = 0;
	let labels = $derived(
		i18n.locale === 'ja'
			? {
					tags: 'タグ',
					reactions: 'リアクション',
					comment: 'コメントする',
					comments: 'コメント',
					write: 'コメントを書く',
					empty: 'まだコメントはありません。最初のコメントをどうぞ。',
					loadError: 'コメントを読み込めませんでした。',
				}
			: {
					tags: 'Tags',
					reactions: 'React',
					comment: 'Comment',
					comments: 'Comments',
					write: 'Write a comment',
					empty: 'No comments yet. Be the first to comment.',
					loadError: 'Could not load comments.',
				},
	);
	// 執筆ページで保存した直後は、AppView が追いつくまで保存した内容を出す（BLOG-07）。
	let saved = $derived(savedArticles.pending(data.post.uri, thread?.post));
	let post = $derived(saved?.post ?? thread?.post);
	let tags = $derived(saved?.tags ?? data.tags);
	$effect(() => {
		const fetched = thread?.post;
		if (fetched && savedArticles.get(data.post.uri)?.post.cid === fetched.cid)
			savedArticles.clear(data.post.uri);
	});
	// 記事末尾の導線（BLOG-08）。プリレンダの値を出しておき、ミュートを効かせた一覧で作り直す。
	let fetchedLinks = $state<{ uri: string; links: BlogArticleLinks }>();
	let links = $derived(fetchedLinks?.uri === data.post.uri ? fetchedLinks.links : data.links);
	$effect(() => {
		void $session?.did;
		void mutes.version;
		const article = {
			uri: data.post.uri,
			createdAt: data.post.createdAt,
			authorDid: data.post.author.did,
			tags,
		};
		let cancelled = false;
		fetchBlogDirectory()
			.then((directory) => {
				if (!cancelled)
					fetchedLinks = {
						uri: article.uri,
						links: blogArticleLinks(visibleBlogItems(directory), article),
					};
			})
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
	});
	const shortDate = (value: string) =>
		new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium' }).format(new Date(value));
	const authorName = (item: BlogLinkItem) => item.author.displayName ?? item.author.handle;
	let text = $derived(post?.text ?? data.post.text);
	let original = $derived(splitArticleText(text));

	// 記事本文の自動翻訳。プリレンダの HTML は原文のまま残し（検索・OGP 用）、
	// AppView のスレッドが読めて langs と cid が揃ってから訳文へ差し替える。
	// AppView は日本語などの記事を取り込み時に英訳しているので、英語ならキャッシュから返る。
	let translationTarget = $derived(languagePreferences.translationLanguage);
	// プリレンダには navigator が無く翻訳先が en に落ちるので、hydration 前は翻訳状態を出さない。
	let hydrated = $state(false);
	let translationEligible = $derived(
		Boolean(
			hydrated &&
			post &&
			languagePreferences.autoTranslate &&
			isTranslationCandidate(post, translationTarget),
		),
	);
	let translation = $derived(
		post && translationEligible
			? postTranslations.entry(post.uri, post.cid, translationTarget)
			: undefined,
	);
	let translating = $derived(
		translationEligible && (!translation || translation.status === 'loading'),
	);
	let translationFailed = $derived(translation?.status === 'failed');
	let translatedText = $derived(translation?.status === 'translated' ? translation.text : '');
	let showOriginal = $state(false);
	let showingTranslation = $derived(Boolean(translatedText) && !showOriginal);
	let translated = $derived(
		translatedText ? splitArticleText(translatedText, Boolean(original.prefix)) : undefined,
	);
	let targetLanguageName = $derived(languageName(translationTarget, i18n.locale));
	$effect(() => {
		if (post && translationEligible && !translation) postTranslations.ensure(post);
	});

	let title = $derived(showingTranslation && translated ? translated.title : original.title);
	let titlePrefix = $derived(original.prefix);
	let body = $derived(showingTranslation && translated ? translated.body : original.body);
	// 見出しの部分を除いた本文の範囲へずらす。見出しの中にある facet は本文には当てない。
	const shiftFacets = (facets: Facet[] | undefined, prefix: string) => {
		const offset = new TextEncoder().encode(prefix).length;
		return facets
			?.filter((facet) => facet.index.byteStart >= offset)
			.map((facet) => ({
				...facet,
				index: {
					byteStart: facet.index.byteStart - offset,
					byteEnd: facet.index.byteEnd - offset,
				},
			}));
	};
	let bodyFacets = $derived(
		// 訳文には原文のバイト位置を使わず、絵文字とメンションだけを訳文へ当て直す（I18N-05・BLOG-06）。
		showingTranslation && translated
			? shiftFacets(reapplyTranslationFacets(text, post?.facets, translatedText), translated.prefix)
			: shiftFacets(post?.facets, titlePrefix),
	);
	let author = $derived(post?.author ?? data.post.author);
	// 本文に `![alt](url)` で置いた画像・URL だけの行に置いたリンクカードはその位置に出す。
	// 残りの画像の先頭はヘッダー、それ以外とカードは本文の後ろにまとめる（フィードと共通）。
	let images = $derived(post?.images ?? []);
	let linkCards = $derived(post?.linkCards ?? []);
	let media = $derived(
		articleMedia(text, images, linkCards, [new URL(APPVIEW_URL, 'http://localhost').origin]),
	);
	let cover = $derived(media.cover);
	let bodyImages = $derived(media.looseImages);
	let looseLinkCards = $derived(media.looseLinkCards);
	let reactions = $derived(post?.reactions ?? []);
	let replies = $derived([
		...(thread?.replies ?? []).filter(
			(reply) => !optimisticPosts.items.some((item) => item.uri === reply.uri),
		),
		...optimisticPosts.items.filter((item) => item.reply?.root.uri === data.post.uri),
	]);
	let depths = $derived(replyDepths(data.post.uri, [...(post ? [post] : []), ...replies]));
	followPostedScroll(() => replies);

	async function refresh() {
		const version = ++refreshVersion;
		const viewer = $session?.did;
		const next = (await getThread(data.post.uri)).thread;
		if (version !== refreshVersion || viewer !== $session?.did) return;
		optimisticPosts.reconcile([next.post, ...next.replies]);
		if (Date.now() < reactionHoldUntil && post) next.post.reactions = post.reactions;
		thread = next;
		error = '';
	}
	function shareReactions(next: ReactionView[]) {
		if (!thread) return;
		reactionHoldUntil = Date.now() + 15_000;
		thread = { ...thread, post: { ...thread.post, reactions: next } };
	}
	/** 返信できる人の制限（FEED-11）。投稿者本人は常に書ける。 */
	const canReply = $derived(
		!post?.replyDisabled || ($session?.did !== undefined && $session.did === post.author.did),
	);
	function reply() {
		if (!post) return;
		if (!$session) {
			void goto('/login');
			return;
		}
		composerHost.openReply(post, 'feed');
	}
	function replyDeleted(uri: string) {
		if (thread) thread = { ...thread, replies: thread.replies.filter((item) => item.uri !== uri) };
	}
	onMount(() => {
		hydrated = true;
		const unsubscribe = session.subscribe(() => {
			reactionHoldUntil = 0;
			void refresh().catch(
				(cause) => (error = cause instanceof Error ? cause.message : String(cause)),
			);
		});
		const timer = setInterval(() => {
			if (
				document.visibilityState === 'visible' &&
				(optimisticPosts.items.some((item) => item.reply?.root.uri === data.post.uri) ||
					savedArticles.get(data.post.uri))
			)
				void refresh().catch(() => undefined);
		}, 3_000);
		return () => {
			unsubscribe();
			refreshVersion++;
			clearInterval(timer);
		};
	});
</script>

<svelte:head>
	<!-- standard.site の document 検証。プリレンダの記事は SPA 関数（og/html.ts）を通らないので、ここでも出す。 -->
	{#if data.post.uri.includes('/site.standard.document/')}
		<link rel="site.standard.document" href={data.post.uri} />
	{/if}
</svelte:head>

<article class="blog-article">
	{#if cover}
		<div class="blog-cover">
			<img src={cover.url.startsWith('/') ? APPVIEW_URL + cover.url : cover.url} alt={cover.alt} />
		</div>
	{/if}
	<header class="blog-header">
		<h1>{title}</h1>
		<div class="blog-byline">
			<AvatarLink actor={author} size="small" />
			<div class="blog-author">
				<a href={'/profile/' + author.did}>{author.displayName ?? author.handle}</a>
				<span>@{author.handle}</span>
			</div>
			<time datetime={post?.createdAt ?? data.post.createdAt}>
				{new Date(post?.createdAt ?? data.post.createdAt).toLocaleDateString(dateLocale(), {
					year: 'numeric',
					month: 'long',
					day: 'numeric',
				})}
			</time>
			{#if post && !post.deleted && $session?.did === post.author.did}
				<div class="blog-manage">
					<ChatBubble {post} managementOnly ondeleted={() => void goto('/blog')} />
				</div>
			{/if}
		</div>
		{#if tags.length}
			<div class="blog-tags" aria-label={labels.tags}>
				{#each tags as tag}<a href={blogResultsHref({ tag })}>#{tag}</a>{/each}
			</div>
		{/if}
	</header>

	{#if translating}
		<p class="blog-translation" aria-live="polite">
			<Spinner size="sm" inline decorative />
			<span>{m.translatingTo({ language: targetLanguageName })}</span>
		</p>
	{:else if translatedText}
		<p class="blog-translation" aria-live="polite">
			<Icon name="language" size={15} />
			<span>{showOriginal ? m.showingOriginalArticle() : m.translationLabel()}</span>
			<button type="button" onclick={() => (showOriginal = !showOriginal)}
				>{showOriginal ? m.showTranslatedArticle() : m.showOriginalText()}</button
			>
		</p>
	{:else if translationFailed && post}
		<p class="blog-translation" aria-live="polite">
			<span>{m.translationFailed()}</span>
			<button type="button" onclick={() => post && void postTranslations.retry(post)}
				>{m.translationRetry()}</button
			>
		</p>
	{/if}

	<div class="blog-body post-text" lang={showingTranslation ? translationTarget : undefined}>
		<RichText text={body} facets={bodyFacets} {images} {linkCards} />
	</div>
	{#if bodyImages.length}<div class="blog-media"><ImageGallery images={bodyImages} /></div>{/if}
	{#if looseLinkCards.length}<div class="blog-links">
			{#each looseLinkCards as card}<LinkCard {card} />{/each}
		</div>{/if}

	{#if post}
		<div class="blog-interactions blog-interactions-end" aria-label={labels.reactions}>
			<ReactionBar
				uri={post.uri}
				cid={post.cid}
				{reactions}
				onchange={shareReactions}
				showReactors={$session?.did === post.author.did}
				bind:pickerOpen={bottomPickerOpen}
				pickerAnchor={bottomReactionButton}
				suggest
			/>
			<div class="blog-action-buttons">
				<Button
					variant="secondary"
					size="sm"
					type="button"
					bind:ref={bottomReactionButton}
					aria-label={m.addReactionAria()}
					aria-expanded={bottomPickerOpen}
					onclick={() => (bottomPickerOpen = !bottomPickerOpen)}
				>
					<Icon name="emojiPlus" size={19} /> <span>{labels.reactions}</span>
				</Button>
				{#if canReply}<Button variant="secondary" size="sm" type="button" onclick={reply}
						><Icon name="reply" size={18} /> <span>{labels.comment}</span></Button
					>{/if}
			</div>
		</div>
	{/if}

	{#if !post?.deleted}
		<!-- BLOG-09: 翻訳表示中でも原文のタイトルを使う（リンク先のOGPが原文のため）。 -->
		<PageShare
			heading={m.shareBlogHeading()}
			url={withShareLang(nagiPageUrl(blogPath(data.post.uri)), i18n.locale)}
			text={original.title}
			kind="blog"
		/>
	{/if}

	{#if links && (links.previous || links.next || links.sameTag.length || links.sameAuthor.length)}
		<nav class="blog-related" aria-label={m.blogRelated()}>
			{#if links.previous || links.next}
				<div class="blog-pager">
					{#if links.previous}
						<a class="blog-pager-link previous" href={blogPath(links.previous.uri)}>
							<span class="blog-pager-label"
								><Icon name="chevron" size={14} />{m.blogPrevious()}</span
							>
							<span class="blog-pager-title">{links.previous.title}</span>
						</a>
					{/if}
					{#if links.next}
						<a class="blog-pager-link next" href={blogPath(links.next.uri)}>
							<span class="blog-pager-label">{m.blogNext()}<Icon name="chevron" size={14} /></span>
							<span class="blog-pager-title">{links.next.title}</span>
						</a>
					{/if}
				</div>
			{/if}
			{#snippet relatedList(heading: string, href: string, items: BlogLinkItem[])}
				<section class="blog-related-group">
					<header>
						<h2>{heading}</h2>
						<a {href}>{m.blogShelfMore()}</a>
					</header>
					<ul>
						{#each items as item (item.uri)}
							<li>
								<a href={blogPath(item.uri)}>
									<span class="blog-related-title">{item.title}</span>
									<span class="blog-related-meta"
										>{authorName(item)} ·
										<time datetime={item.createdAt}>{shortDate(item.createdAt)}</time></span
									>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/snippet}
			{#if links.tag && links.sameTag.length}
				{@render relatedList(
					m.blogSameTag({ tag: links.tag }),
					blogResultsHref({ tag: links.tag }),
					links.sameTag,
				)}
			{/if}
			{#if links.sameAuthor.length}
				{@render relatedList(
					m.blogSameAuthor({ name: author.displayName ?? author.handle }),
					blogResultsHref({ author: author.did }),
					links.sameAuthor,
				)}
			{/if}
		</nav>
	{/if}

	<section class="blog-comments" id="comments" aria-labelledby="comments-title">
		<div class="comments-heading">
			<h2 id="comments-title">{labels.comments} <span>{replies.length}</span></h2>
			{#if post && canReply}<Button variant="secondary" size="sm" type="button" onclick={reply}
					>{labels.write}</Button
				>{:else if post}<span class="comments-closed">{m.replyClosed()}</span>{/if}
		</div>
		{#if error && !thread}<p class="state error" role="alert">{labels.loadError} {error}</p>
		{:else if !thread}<Spinner />
		{:else if !replies.length}<p class="comments-empty">{labels.empty}</p>
		{:else}
			<div class="blog-comment-list">
				{#each replies as comment (comment.uri)}
					<div
						class="blog-comment"
						id={'comment-' + comment.uri.split('/').pop()}
						style:--reply-indent={replyIndent(depths.get(comment.uri) ?? 1)}
						data-post-uri={comment.uri}
						data-optimistic-key={comment.optimisticKey}
					>
						<ChatBubble
							post={comment}
							ondeleted={replyDeleted}
							onposted={refresh}
							collapsible={false}
							permalinkHref={'#comment-' + comment.uri.split('/').pop()}
						/>
					</div>
				{/each}
			</div>
		{/if}
	</section>
</article>

{#if showHero}
	<div class="blog-introduction">
		<GuestHero />
	</div>
{/if}

<style>
	.blog-article {
		padding-block: 20px 48px;
	}
	.blog-cover {
		margin-block-end: 32px;
		overflow: hidden;
		border-radius: 18px;
		background: var(--bg-inset);
	}
	.blog-cover img {
		display: block;
		width: 100%;
		max-height: 420px;
		object-fit: cover;
	}
	.blog-header {
		padding-bottom: 24px;
		border-bottom: 1px solid var(--line);
	}
	.blog-translation {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 8px;
		margin: 18px 0 0;
		color: var(--text-muted);
		font-size: 13px;
	}
	.blog-translation button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--accent-strong);
		font-size: inherit;
	}
	.blog-translation button:hover {
		text-decoration: underline;
	}
	h1 {
		margin: 0 0 24px;
		font-size: clamp(1.8rem, 4vw, 2.7rem);
		line-height: 1.35;
		letter-spacing: -0.025em;
		overflow-wrap: anywhere;
	}
	.blog-byline {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--text-muted);
		font-size: 13px;
	}
	.blog-author {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	.blog-author a {
		color: var(--text);
		font-weight: 700;
		text-decoration: none;
	}
	.blog-author span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.blog-byline time {
		margin-inline-start: 8px;
		white-space: nowrap;
	}
	.blog-manage {
		margin-inline-start: auto;
	}
	.blog-manage :global(.post-row.management-only) {
		margin: 0;
	}
	.blog-manage :global(.post-actions) {
		margin-top: 0;
	}
	.blog-tags {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 22px;
	}
	.blog-tags a {
		padding: 5px 11px;
		border-radius: 999px;
		background: var(--bg-inset);
		color: var(--accent-strong);
		font-size: 13px;
		text-decoration: none;
	}
	.blog-tags a:hover {
		background: var(--bg-hover);
	}
	.blog-interactions {
		padding: 18px 0;
		border-bottom: 1px solid var(--line);
	}
	.blog-interactions-end {
		margin-top: 32px;
		border-top: 1px solid var(--line);
	}
	/* 操作の行の下線と重ねない。 */
	.blog-interactions-end + :global(.page-share) {
		margin-block-start: 0;
		border-block-start: 0;
	}
	.blog-action-buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 12px;
	}
	.blog-body {
		margin: 32px 0;
	}

	.blog-media,
	.blog-links {
		margin: 24px 0;
	}
	.blog-related {
		display: grid;
		gap: 28px;
		margin-top: 40px;
	}
	.blog-pager {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}
	.blog-pager-link {
		display: grid;
		gap: 4px;
		min-width: 0;
		padding: 12px 14px;
		border: 1px solid var(--line);
		border-radius: var(--radius-m);
		color: inherit;
		text-decoration: none;
	}
	.blog-pager-link:hover {
		border-color: var(--accent);
	}
	.blog-pager-link.next {
		grid-column: 2;
		text-align: end;
	}
	.blog-pager-label {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		color: var(--text-faint);
		font-size: 0.78rem;
	}
	.blog-pager-link.next .blog-pager-label {
		justify-content: flex-end;
	}
	.blog-pager-link.previous .blog-pager-label :global(svg) {
		transform: scaleX(-1);
	}
	.blog-pager-title {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.blog-related-group header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--line);
	}
	.blog-related-group h2 {
		min-width: 0;
		margin: 0;
		font-size: 1.05rem;
		overflow-wrap: anywhere;
	}
	.blog-related-group header a {
		color: var(--accent-strong);
		font-size: 0.82rem;
		text-decoration: none;
		white-space: nowrap;
	}
	.blog-related-group ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.blog-related-group li a {
		display: grid;
		gap: 2px;
		padding: 10px 0;
		border-bottom: 1px solid var(--line);
		color: inherit;
		text-decoration: none;
	}
	.blog-related-group li a:hover .blog-related-title {
		color: var(--accent-strong);
	}
	.blog-related-title {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.blog-related-meta {
		color: var(--text-faint);
		font-size: 0.78rem;
	}
	.blog-comments {
		margin-top: 48px;
	}
	.comments-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding-bottom: 16px;
		border-bottom: 1px solid var(--line);
	}
	.comments-closed {
		color: var(--text-faint);
		font-size: 0.8rem;
	}
	.comments-heading h2 {
		margin: 0;
		font-size: 1.3rem;
	}
	.comments-heading h2 span {
		color: var(--text-muted);
		font-size: 0.85em;
	}
	.comments-empty {
		padding: 25px 0;
		color: var(--text-muted);
	}
	.blog-comment-list {
		padding-top: 12px;
	}
	.blog-comment {
		padding-left: calc(var(--reply-indent) * 18px);
		margin: 0 0 12px;
	}
	@media (max-width: 600px) {
		.blog-article {
			padding-block: 0 32px;
		}
		.blog-cover {
			margin-block-end: 24px;
		}
		.blog-byline {
			flex-wrap: wrap;
		}
		.blog-pager {
			grid-template-columns: minmax(0, 1fr);
		}
		.blog-pager-link.next {
			grid-column: 1;
		}
		.blog-byline time {
			order: 1;
			margin-inline-start: 0;
			width: 100%;
			padding-left: 42px;
		}
	}
</style>
