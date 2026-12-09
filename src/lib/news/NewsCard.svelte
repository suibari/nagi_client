<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import type { ActorView, NewsView } from '$lib/api/types';
	import { newsBotPost, safeNewsUrl } from '$lib/news/bot-post';
	import { quoteNews, shareNews } from '$lib/news/actions';
	import { safeNewsImageUrl } from '$lib/news/image';
	import { onImageError } from '$lib/media/thumbnail';
	import { m, dateLocale, localeReady, stableDateTime } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { deleteOwnNews } from '$lib/atproto/records';
	import Icon from '$lib/components/shell/Icon.svelte';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import ReactionBar from '$lib/components/ReactionBar.svelte';
	import BookmarkActions from '$lib/components/BookmarkActions.svelte';
	import ContentWarningMask from '$lib/components/ContentWarningMask.svelte';
	import PostDeleteDialog from '$lib/components/PostDeleteDialog.svelte';
	import { contentModerationDisplay } from '$lib/moderation/preferences.svelte';
	import { automaticModerationReasons } from '$lib/moderation/reasons';
	let {
		news,
		botActor,
		unread = false,
		embedded = false,
		clampTitle = true,
		reasonGenre,
		showImage = false,
		permalink,
		compact = false,
		featured = false,
		fullComment = false,
	}: {
		news: NewsView;
		botActor?: ActorView;
		/** 前回ニュース一覧を見た時点より新しいか。カード左端にマークを出す。 */
		unread?: boolean;
		/**
		 * 動的枠の「おすすめの理由」に出す関心ジャンル。指定しなければラベル行ごと出ない
		 * （一覧・検索・プロフィール・カルーセルは従来どおり）。
		 */
		reasonGenre?: string;
		/** OGP画像を配信元から直接読み込む。ニュースページでだけ有効にする。 */
		showImage?: boolean;
		/** 外側のセクション内に置くときは、カード自身の枠と影を持たせない。 */
		embedded?: boolean;
		/** カルーセルなど高さを揃える表示では、タイトルを2行に収める。 */
		clampTitle?: boolean;
		/**
		 * この記事の Nagi 内ページ（`/news/<rkey>`）。渡すと見出しがそのリンクになる。
		 * 一覧からパーマリンクへ内部リンクが張られ、検索エンジンが sitemap 以外の
		 * 経路でも記事ページへ辿り着ける。
		 */
		permalink?: string;
		/** ニュース一覧・日付別ページの小型カード（NEWS-11）。 */
		compact?: boolean;
		/** 「今日のおすすめ」枠（NEWS-11）。`permalink` と画像があればサムネイルを出す。 */
		featured?: boolean;
		/** 詳細ページ。botたんのコメントを省略せずに出す（NEWS-10）。 */
		fullComment?: boolean;
	} = $props();
	let shared = $state(false);
	let shareError = $state('');
	let reactionPickerOpen = $state(false);
	let reactionButton = $state<HTMLButtonElement>();
	let deleting = $state(false);
	let confirmingDelete = $state(false);
	let deleteError = $state('');
	let deleted = $state(false);
	let safeUrl = $derived(safeNewsUrl(news.url));
	let safeImage = $derived(safeNewsImageUrl(news.image));
	let imageFailed = $state(false);
	let botPost = $derived(newsBotPost(news, botActor));
	// コメントは登録後にワーカーが付けるので、付くまでは吹き出しを出さない。
	let hasBotComment = $derived(Boolean(news.botComment?.trim()));
	// ユーザーが追加したニュースは審査なしで即時掲載する。自動モデレーションで札が
	// 付いたものは、投稿と同じ表示設定に従ってカード全体を伏せる（または出さない）。
	let moderation = $derived(contentModerationDisplay({ moderationLabels: news.moderationLabels }));
	let moderationReasons = $derived(automaticModerationReasons(news.moderationLabels));
	// プリレンダとハイドレーション直後は JST・日本語で固定し、マウント後に閲覧者の
	// ロケールとタイムゾーンへ切り替える。固定しないとビルド(UTC)と閲覧者(JST)で
	// 時刻表示が9時間ずれ、全カードが静かに描き変わる。
	let publishedLabel = $derived(
		news.publishedAt
			? localeReady()
				? new Date(news.publishedAt).toLocaleString(dateLocale(), {
						month: 'short',
						day: 'numeric',
						hour: '2-digit',
						minute: '2-digit',
					})
				: stableDateTime(news.publishedAt)
			: '',
	);
	async function share() {
		try {
			if (!(await shareNews(news))) return;
			shared = true;
			setTimeout(() => (shared = false), 2000);
		} catch {
			shareError = m.newsShareFailed();
		}
	}
	function toggleReactionPicker() {
		if (!$session) {
			location.href = '/login';
			return;
		}
		reactionPickerOpen = !reactionPickerOpen;
	}
	async function removeNews() {
		if (deleting) return;
		deleting = true;
		deleteError = '';
		try {
			await deleteOwnNews(news.uri);
			confirmingDelete = false;
			deleted = true;
		} catch {
			deleteError = m.newsDeleteFailed();
		} finally {
			deleting = false;
		}
	}
</script>

{#if !deleted && !moderation.hidden}<article
		class="news-card"
		class:unread
		class:embedded
		class:compact
		class:featured
	>
		<ContentWarningMask
			kind="content"
			active={moderation.warn}
			title={m.moderationAutomaticWarning()}
			reasons={moderationReasons}
		>
			{#if reasonGenre}<p class="news-reason">
					<Icon name="heart" size={14} /><span
						>{m.newsRecommendedReason({ genre: reasonGenre })}</span
					>
				</p>{/if}
			<!-- 「記事を読む」ボタンは置かない。記事へはサムネイルから飛べるので、
		     サムネイルを出さない一覧（検索・プロフィールなど）のために配信元名を記事リンクにする。 -->
			<div class="news-meta">
				{#if safeUrl}<a class="news-source" href={safeUrl} target="_blank" rel="noopener noreferrer"
						>{news.sourceName ?? m.newsSourceUnknown()}<span
							class="news-external"
							aria-hidden="true">↗</span
						><span class="visually-hidden">{m.newsExternalLink()}</span></a
					>{:else}<span>{news.sourceName ?? m.newsSourceUnknown()}</span
					>{/if}{#if news.submittedBy}<a
						class="news-submitter"
						href={`/profile/${news.submittedBy.did}`}
						>{m.newsSubmittedBy({
							name: news.submittedBy.displayName ?? news.submittedBy.handle,
						})}</a
					>{/if}{#if news.publishedAt}<time datetime={news.publishedAt}>{publishedLabel}</time>{/if}
			</div>
			<h3 class:clamped={clampTitle} title={news.title}>
				{#if permalink}<a class="news-permalink-link" href={permalink}>{news.title}</a
					>{:else}{news.title}{/if}
			</h3>
			{#if showImage && !compact && safeImage && safeUrl && !imageFailed}<a
					class="news-image"
					href={safeUrl}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={`${m.newsOpenArticle()} ${m.newsExternalLink()}`}
					><span class="news-image-external" aria-hidden="true">↗</span><img
						src={safeImage}
						alt=""
						loading="lazy"
						decoding="async"
						referrerpolicy="no-referrer"
						{@attach onImageError(() => (imageFailed = true))}
					/></a
				>{:else if featured && permalink && safeImage && !imageFailed}<a
					class="news-image"
					href={permalink}
					tabindex="-1"
					aria-hidden="true"
					><img
						src={safeImage}
						alt=""
						decoding="async"
						referrerpolicy="no-referrer"
						{@attach onImageError(() => (imageFailed = true))}
					/></a
				>{/if}
			{#if hasBotComment && compact}<p class="news-bot-line" class:clamped={!featured}>
					<span class="news-bot-avatar"><Avatar actor={botPost.author} size="small" /></span><span
						class="visually-hidden">{botPost.author.displayName ?? botPost.author.handle}:</span
					>{news.botComment}
				</p>{:else if hasBotComment}<ChatBubble
					post={botPost}
					displayOnly
					collapsible={!fullComment}
				/>{/if}
			<div class="news-footer">
				<ReactionBar
					uri={news.uri}
					cid={news.cid}
					reactions={news.reactions}
					showReactors={false}
					bind:pickerOpen={reactionPickerOpen}
					pickerAnchor={reactionButton}
				/>
				<div class="news-actions">
					<!-- 主要アクションは「読む」ではなく、自分の話を書く「コメントする」（ニュースの引用投稿）。 -->
					<Button
						variant="primary"
						size="sm"
						class="news-comment"
						type="button"
						onclick={() => quoteNews(news)}><Icon name="quote" size={16} />{m.newsComment()}</Button
					>
					<button
						bind:this={reactionButton}
						class="ghost icon-action timeline-action"
						class:active={reactionPickerOpen}
						type="button"
						aria-label={m.addReactionAria()}
						title={m.addReactionAria()}
						aria-expanded={reactionPickerOpen}
						onclick={toggleReactionPicker}
					>
						<Icon name="emojiPlus" size={18} />
					</button>
					{#if !compact}<BookmarkActions subject={{ kind: 'news', uri: news.uri }} />{/if}
					{#if !compact && $session && news.submittedBy?.did === $session.did}<button
							class="ghost icon-action timeline-action"
							type="button"
							disabled={deleting}
							onclick={() => (confirmingDelete = true)}
							aria-label={m.newsDelete()}
							title={m.newsDelete()}><Icon name="trash" size={18} /></button
						>{/if}
					{#if !compact}<button
							class="ghost icon-action timeline-action"
							type="button"
							onclick={share}
							aria-label={shared ? m.newsCopied() : m.newsShare()}
							title={shared ? m.newsCopied() : m.newsShare()}
							><Icon name="share" size={18} /></button
						>{/if}
				</div>
			</div>
			{#if shareError}<p class="error" role="alert">{shareError}</p>{/if}
		</ContentWarningMask>
	</article>{/if}

{#if confirmingDelete}<PostDeleteDialog
		busy={deleting}
		error={deleteError}
		title={m.newsDelete()}
		message={m.newsDeleteConfirm()}
		onconfirm={() => void removeNews()}
		oncancel={() => (confirmingDelete = false)}
	/>{/if}

<style>
	.news-card {
		display: flex;
		flex-direction: column;
		min-inline-size: 0;
		max-inline-size: 100%;
		padding: 12px 0;
		border: 0;
		border-radius: 0;
		background: transparent;
	}
	/* おすすめの理由は、カードの頭に添える小さな注記。色はアイコンだけに留める。 */
	.news-reason {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		align-self: flex-start;
		max-inline-size: 100%;
		margin: 0 0 8px;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 1.5;
	}
	.news-reason :global(svg) {
		color: var(--accent-strong);
	}
	.news-reason span {
		min-inline-size: 0;
		overflow-wrap: anywhere;
	}
	.news-reason :global(svg) {
		flex: none;
	}
	/* 外枠を復活させず、未読だけ左のアクセントバーで示す。 */
	/* CWの包みを挟んでも、フッターを下端へ寄せる縦並びを保つ（カルーセルの高さ揃え）。 */
	.news-card > :global(.cw-mask),
	.news-card > :global(.cw-mask > .cw-content) {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-inline-size: 0;
	}
	.news-card > :global(.cw-mask.concealed) {
		border-radius: var(--r-md);
	}
	.news-card.unread {
		padding-inline-start: 12px;
		background: transparent;
	}
	.news-card.embedded {
		inline-size: 100%;
		block-size: 100%;
		box-sizing: border-box;
		border: 0;
		background: transparent;
	}
	.news-card.unread.embedded {
		padding-inline-start: 12px;
		background: transparent;
	}
	.news-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 12px;
		row-gap: 4px;
		min-inline-size: 0;
		color: var(--text-muted);
		font-size: 12px;
	}
	.news-meta > span,
	.news-meta > a {
		min-inline-size: 0;
		overflow-wrap: anywhere;
		color: inherit;
		text-decoration: none;
	}
	.news-meta > a:hover,
	.news-meta > a:focus-visible {
		color: var(--accent-strong);
		text-decoration: underline;
	}
	.news-meta time {
		margin-inline-start: auto;
		font-variant-numeric: tabular-nums;
	}
	.news-external {
		margin-inline-start: 2px;
		font-size: 0.9em;
	}
	.news-image {
		position: relative;
		display: block;
		inline-size: 100%;
		aspect-ratio: 1.91 / 1;
		margin-block: 0 12px;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-soft);
	}
	.news-image-external {
		position: absolute;
		z-index: 1;
		inset-block-start: 8px;
		inset-inline-end: 8px;
		display: grid;
		place-items: center;
		inline-size: 28px;
		block-size: 28px;
		border-radius: 50%;
		background: var(--bg-raised);
		color: var(--text);
		font-size: 14px;
		line-height: 1;
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.2);
	}
	.news-image img {
		display: block;
		inline-size: 100%;
		block-size: 100%;
		object-fit: cover;
	}
	h3 {
		margin: 8px 0 12px;
		font-size: 17px;
		font-weight: 600;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}
	.news-card h3 :global(a.news-permalink-link) {
		color: inherit;
		text-decoration: none;
	}
	.news-card h3 :global(a.news-permalink-link):hover,
	.news-card h3 :global(a.news-permalink-link):focus-visible {
		text-decoration: underline;
	}
	h3.clamped {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		min-block-size: 3.2em;
		overflow: hidden;
	}
	.news-bot-line {
		display: block;
		margin: 0;
		color: var(--text);
		font-size: 13px;
		line-height: 1.6;
		overflow-wrap: anywhere;
	}
	.news-bot-line.clamped {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.news-bot-avatar {
		display: inline-block;
		margin-inline-end: 6px;
		vertical-align: middle;
	}
	.news-bot-avatar :global(.avatar) {
		inline-size: 20px;
		block-size: 20px;
		font-size: 10px;
	}
	.news-card.compact {
		padding-block: 10px;
	}
	.news-card.compact h3 {
		margin: 4px 0 6px;
		font-size: 15px;
		line-height: 1.5;
	}
	.news-card.compact .news-actions {
		margin-top: 4px;
	}
	.news-card.featured h3 {
		margin: 6px 0 10px;
		font-size: 19px;
		line-height: 1.55;
	}
	.news-footer {
		margin-top: auto;
	}
	.news-actions {
		display: flex;
		align-items: center;
		gap: 4px;
		flex-wrap: wrap;
		margin-top: 8px;
	}
	.news-actions .icon-action {
		width: 36px;
		height: 36px;
	}
	.error {
		color: var(--danger);
	}
</style>
