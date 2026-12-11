<script lang="ts">
	import type { BlogDirectoryItem } from '$lib/blog/directory';
	import { blogPath } from '$lib/blog/indexable';
	import { blogResultsHref } from '$lib/blog/shelves';
	import { APPVIEW_URL } from '$lib/api/appview';
	import { onImageError, thumbnailUrl } from '$lib/media/thumbnail';
	import { translatedBlogSummary } from '$lib/blog/directoryTranslations';
	import { dateLocale, m } from '$lib/i18n/i18n.svelte';
	import ReactionBar from './ReactionBar.svelte';
	import Avatar from './Avatar.svelte';

	let {
		item,
		translatedText,
		translatedLang,
		variant = 'list',
	}: {
		item: BlogDirectoryItem;
		/** 一覧が AppView のキャッシュから引いた訳文。無ければ原文を出す。 */
		translatedText?: string;
		translatedLang?: string;
		/** shelf は棚に並べる小さなカード。抜粋・リアクション・タグを省く。 */
		variant?: 'list' | 'shelf';
	} = $props();
	let summary = $derived(
		translatedText
			? translatedBlogSummary(item.text, translatedText)
			: { title: item.title, description: item.description },
	);
	let published = $derived(
		new Intl.DateTimeFormat(dateLocale(), { dateStyle: 'medium' }).format(new Date(item.createdAt)),
	);
	const resolve = (url: string) => (url.startsWith('/') ? APPVIEW_URL + url : url);
	// MEDIA-07
	let coverThumbnail = $derived(
		item.headerImage ? thumbnailUrl(item.headerImage, 'feed_thumbnail') : undefined,
	);
	let failedCoverThumbnail = $state<string>();
	let coverSrc = $derived(
		coverThumbnail && coverThumbnail !== failedCoverThumbnail
			? coverThumbnail
			: item.headerImage && resolve(item.headerImage),
	);
</script>

<article
	class="blog-card"
	class:blog-card-shelf={variant === 'shelf'}
	data-post-uri={item.uri}
	data-optimistic-key={item.optimisticKey}
>
	{#if item.headerImage}
		<a
			class="blog-card-cover"
			href={item.optimisticState === 'sending' ? undefined : blogPath(item.uri)}
			tabindex="-1"
			aria-hidden="true"
		>
			<img
				src={coverSrc}
				alt=""
				loading="lazy"
				{@attach onImageError(() => {
					if (coverSrc === coverThumbnail) failedCoverThumbnail = coverThumbnail;
				})}
			/>
		</a>
	{/if}
	<div class="blog-card-content">
		<a
			class="blog-card-main"
			href={item.optimisticState === 'sending' ? undefined : blogPath(item.uri)}
		>
			<h2 lang={translatedText ? translatedLang : undefined}>{summary.title}</h2>
			{#if item.optimisticState}<span class="post-sending" role="status"
					>{item.optimisticState === 'sending' ? m.postSending() : m.postCreated()}</span
				>{/if}
			{#if summary.description && variant !== 'shelf'}
				<p lang={translatedText ? translatedLang : undefined}>{summary.description}</p>
			{/if}
			<span class="blog-card-byline">
				{#if item.author.avatar}<Avatar actor={item.author} size="small" />{/if}
				<span class="blog-card-author">{item.author.displayName ?? item.author.handle}</span>
				<span aria-hidden="true">·</span>
				<time datetime={item.createdAt}>{published}</time>
				{#if translatedText}<span aria-hidden="true">·</span>
					<span>{m.translationLabel()}</span>{/if}
			</span>
		</a>
		<!-- ブログを選ぶときの手がかり。数は出さず、どんな気持ちが届いているかだけを見せる。
		     一覧は公開キャッシュなので、ここでは付け外しさせない（記事を開いてから）。 -->
		{#if item.reactions?.length && variant !== 'shelf'}
			<div class="blog-card-reactions">
				<ReactionBar uri={item.uri} cid="" reactions={item.reactions} readOnly />
			</div>
		{/if}
		{#if item.tags.length && variant !== 'shelf'}
			<ul class="blog-card-tags" aria-label={m.blogTags()}>
				{#each item.tags as tag (tag)}
					<li><a href={blogResultsHref({ tag })}>#{tag}</a></li>
				{/each}
			</ul>
		{/if}
	</div>
</article>
