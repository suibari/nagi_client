<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { getThread } from '$lib/api/appview';
	import type { ThreadView } from '$lib/api/types';
	import ChatBubble from '$lib/components/ChatBubble.svelte';
	import GuestHero from '$lib/components/GuestHero.svelte';
	import BotReplyStatus from '$lib/components/BotReplyStatus.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { goto } from '$app/navigation';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { optimisticPosts } from '$lib/feed/optimistic-posts.svelte';
	import { followPostedScroll, threadRootUriFromPage } from '$lib/feed/post-follow.svelte';
	import ThreadFlags from '$lib/components/ThreadFlags.svelte';
	import { listThreadOwner } from '$lib/list-space/records';
	import { handOffListSpace } from '$lib/list-space/pds';
	import { get } from 'svelte/store';
	import ReplyToViewerMark from '$lib/components/ReplyToViewerMark.svelte';
	import { isReplyToViewer } from '$lib/thread/reply-to-viewer';
	import { postTranslations } from '$lib/i18n/postTranslations.svelte';
	import { replyDepths, replyIndent } from '$lib/thread/replyIndent';
	let thread = $state<ThreadView>();
	const kossori = $derived(Boolean(thread?.post.threadKossori ?? thread?.post.kossori));
	let error = $state('');
	let enteringReplyUris = $state<Set<string>>(new Set());
	let entryGeneration = 0;
	const uri = threadRootUriFromPage(page.params.did!, page.params.rkey!, page.url.searchParams);
	let threadRootUri = $derived(thread?.post.uri ?? uri);
	const listOwner = $derived(listThreadOwner(thread?.post.uri ?? uri));
	async function refreshThread() {
		const next = (await getThread(uri)).thread;
		void postTranslations.prepare([next.post, ...next.replies]);
		const hadThread = Boolean(thread);
		const previousUris = new Set(thread?.replies.map((reply) => reply.uri) ?? []);
		const optimisticUris = new Set(optimisticPosts.items.map((item) => item.uri));
		optimisticPosts.reconcile([next.post, ...next.replies]);
		thread = next;
		if (hadThread) {
			const fresh = next.replies
				.map((reply) => reply.uri)
				.filter((replyUri) => !previousUris.has(replyUri) && !optimisticUris.has(replyUri));
			if (fresh.length) {
				const generation = ++entryGeneration;
				enteringReplyUris = new Set(fresh);
				setTimeout(() => {
					if (generation === entryGeneration) enteringReplyUris = new Set();
				}, 700);
			}
		}
	}
	// 楽観返信は時系列の末尾に置く。先頭に積むと、サーバーが取り込んだ瞬間に本来の位置
	// （下）へ飛んでしまい、書いたばかりの返信を見失う。
	let replies = $derived([
		...(thread?.replies ?? []).filter(
			(reply) => !optimisticPosts.items.some((item) => item.uri === reply.uri),
		),
		...optimisticPosts.items.filter((item) => item.reply?.root.uri === threadRootUri),
	]);
	let threadPosts = $derived([...(thread ? [thread.post] : []), ...replies]);
	let replyDepthByUri = $derived(replyDepths(threadRootUri, threadPosts));
	let awaitingBotReply = $derived(
		Boolean(
			thread &&
			[thread.post, ...thread.replies].some(
				(post) => post.botReplyState === 'pending' || post.botReplyState === 'processing',
			),
		),
	);
	// 投稿直後の画面追従。楽観返信 → 確定した返信で DOM が入れ替わるので、
	// 返信リストが変わるたびに追従先を引き直す。
	followPostedScroll(() => replies);
	function postDeleted(deletedUri: string) {
		if (deletedUri === uri || deletedUri === thread?.post.uri) {
			void goto('/');
			return;
		}
		if (thread)
			thread = { ...thread, replies: thread.replies.filter((reply) => reply.uri !== deletedUri) };
	}
	onMount(() => {
		void refreshThread().catch((e) => (error = e.message));
		// リスト限定のスレッドは、開いたときにも取り込みを依頼する（POST-14）。
		const owner = listThreadOwner(uri);
		const current = get(session);
		if (owner && current)
			void handOffListSpace(current, owner).then(() => refreshThread().catch(() => undefined));
		const timer = setInterval(() => {
			// 投稿直後は AppView に投稿が見えてから bot ジョブが作られるまで短い差があり得る。
			// ジョブがまだ無い最初の応答でも、直近3分のスレッドは高速更新を続ける。
			const recentlyCreated = Boolean(
				thread &&
				[thread.post, ...thread.replies].some(
					(post) => !post.isBot && Date.now() - new Date(post.createdAt).valueOf() < 180_000,
				),
			);
			if (
				document.visibilityState === 'visible' &&
				(optimisticPosts.items.some(
					(item) => item.uri === threadRootUri || item.reply?.root.uri === threadRootUri,
				) ||
					recentlyCreated ||
					awaitingBotReply)
			)
				void refreshThread().catch(() => undefined);
		}, 3_000);
		return () => clearInterval(timer);
	});
</script>

<PageHeader eyebrow={m.threadEyebrow()} title={m.threadTitle()} />
<section class="timeline">
	{#if error}<div class="state error">{error}</div>
	{:else if !thread}<Spinner />
	{:else}
		<article class="thread-unit">
			<ThreadFlags {kossori} list={Boolean(listOwner)} />
			<div data-post-uri={thread.post.uri}>
				<ChatBubble post={thread.post} ondeleted={postDeleted} onposted={refreshThread} />
			</div>
			<BotReplyStatus
				state={thread.post.botReplyState}
				createdAt={thread.post.createdAt}
				botActor={thread.botActor}
				optimistic={Boolean(thread.post.optimisticState)}
				indent="0"
			/>
			{#each replies as reply (reply.uri)}
				{@const depth = replyDepthByUri.get(reply.uri) ?? 1}
				<div
					class="thread-reply"
					class:message-entering={enteringReplyUris.has(reply.uri)}
					style="--reply-indent: {replyIndent(depth)}"
					data-post-uri={reply.uri}
					data-optimistic-key={reply.optimisticKey}
				>
					{#if isReplyToViewer(reply, $session?.did, threadPosts)}<ReplyToViewerMark />{/if}
					<ChatBubble post={reply} ondeleted={postDeleted} onposted={refreshThread} />
				</div>
				<BotReplyStatus
					state={reply.botReplyState}
					createdAt={reply.createdAt}
					botActor={thread.botActor}
					optimistic={Boolean(reply.optimisticState)}
					indent={String(replyIndent(depth + 1))}
				/>
			{/each}
		</article>
		{#if $oauthReady && !$session && !kossori && !listOwner && !thread.post.deleted && !thread.post.unavailableReason}
			<GuestHero />
		{/if}
	{/if}
</section>
