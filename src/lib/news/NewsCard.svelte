<script lang="ts">
	import Button from '$lib/components/Button.svelte';
	import type { ActorView, NewsView } from '$lib/api/types';
	import { newsBotPost, safeNewsUrl } from '$lib/news/bot-post';
	import { quoteNews, shareNews } from '$lib/news/actions';
	import { safeNewsImageUrl } from '$lib/news/image';
	import { m, dateLocale, localeReady, stableDateTime } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { deleteOwnNews } from '$lib/atproto/records';
	import Icon from '$lib/components/shell/Icon.svelte';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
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

{#if !deleted && !moderation.hidden}<article class="news-card" class:unread class:embedded>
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
						>{news.sourceName ?? m.newsSourceUnknown()}</a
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
			{#if showImage && safeImage && safeUrl && !imageFailed}<a
					class="news-image"
					href={safeUrl}
					target="_blank"
					rel="noopener noreferrer"
					><img
						src={safeImage}
						alt=""
						loading="lazy"
						decoding="async"
						referrerpolicy="no-referrer"
						onerror={() => (imageFailed = true)}
					/></a
				>{/if}
			{#if hasBotComment}<ChatBubble post={botPost} displayOnly />{/if}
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
					<BookmarkActions subject={{ kind: 'news', uri: news.uri }} />
					{#if $session && news.submittedBy?.did === $session.did}<button
							class="ghost icon-action timeline-action"
							type="button"
							disabled={deleting}
							onclick={() => (confirmingDelete = true)}
							aria-label={m.newsDelete()}
							title={m.newsDelete()}><Icon name="trash" size={18} /></button
						>{/if}
					<button
						class="ghost icon-action timeline-action"
						type="button"
						onclick={share}
						aria-label={shared ? m.newsCopied() : m.newsShare()}
						title={shared ? m.newsCopied() : m.newsShare()}><Icon name="share" size={18} /></button
					>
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
		box-shadow: none;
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
		box-shadow: inset 3px 0 0 var(--accent);
	}
	.news-card.embedded {
		inline-size: 100%;
		block-size: 100%;
		box-sizing: border-box;
		border: 0;
		background: transparent;
		box-shadow: none;
	}
	.news-card.unread.embedded {
		padding-inline-start: 12px;
		background: transparent;
		box-shadow: inset 3px 0 0 var(--accent);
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
	.news-image {
		display: block;
		inline-size: 100%;
		aspect-ratio: 1.91 / 1;
		margin-block: 0 12px;
		overflow: hidden;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--surface-soft);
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
