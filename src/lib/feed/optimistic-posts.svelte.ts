import type { ActorView, FeedItem, PostVideoView, PostView } from '$lib/api/types';
import { buildBlogDirectoryItem, type BlogDirectoryItem } from '$lib/blog/directory';
import type { PostDraft } from '$lib/atproto/records';
import { blueskyVideoUrls } from '$lib/video';

type Entry = { id: string; item: FeedItem; objectUrls: string[] };

/** 動画は添付した時点で変換が済んでいるので、投稿前から配信先の URL が決まる。 */
function optimisticVideo(did: string, video: PostDraft['video']): PostVideoView | undefined {
	const cid = (video?.video as { ref?: { $link?: string } } | undefined)?.ref?.$link;
	if (!video || !cid) return undefined;
	return {
		...blueskyVideoUrls(did, cid),
		...(video.alt ? { alt: video.alt } : {}),
		...(video.contentWarning ? { contentWarning: true } : {}),
		...(video.aspectRatio ? { aspectRatio: video.aspectRatio } : {}),
	};
}

class OptimisticPosts {
	entries = $state<Entry[]>([]);
	blogs = $state<
		(BlogDirectoryItem & { optimisticKey: string; optimisticState: 'sending' | 'indexing' })[]
	>([]);
	#actors = new Map<string, ActorView>();

	get items(): FeedItem[] {
		return this.entries.map((entry) => entry.item);
	}

	remember(items: PostView[]) {
		for (const item of items) this.#actors.set(item.author.did, item.author);
	}
	rememberActor(actor: ActorView) {
		this.#actors.set(actor.did, actor);
	}

	author(did: string): ActorView {
		return this.#actors.get(did) ?? { did, handle: did };
	}

	add(
		draft: PostDraft,
		did: string,
		context: {
			replyParent?: PostView;
			quote?: PostView;
			threadKossori?: boolean;
			threadListOnly?: boolean;
			articleTags?: string[];
		} = {},
	) {
		const id = crypto.randomUUID();
		const objectUrls: string[] = [];
		const localUrl = (blob?: Blob) => {
			if (!blob) return undefined;
			const url = URL.createObjectURL(blob);
			objectUrls.push(url);
			return url;
		};
		const item: FeedItem = {
			uri: `optimistic://${id}`,
			cid: id,
			author: this.author(did),
			text: draft.text,
			facets: draft.facets,
			...(draft.cwRestricted && { cwRestricted: true }),
			langs: draft.langs,
			...(draft.labels?.values.length && {
				selfLabels: draft.labels.values.map((label) => label.val),
			}),
			createdAt: draft.createdAt,
			indexedAt: draft.createdAt,
			...(draft.reply && { reply: draft.reply }),
			...(draft.attachments.length && {
				images: draft.attachments.map((attachment) => ({
					url: localUrl(attachment.blob)!,
					alt: attachment.alt,
					...(attachment.contentWarning ? { contentWarning: true } : {}),
					aspectRatio: attachment.aspectRatio,
				})),
			}),
			...(optimisticVideo(did, draft.video) && { video: optimisticVideo(did, draft.video) }),
			...(draft.linkCards.length && {
				linkCards: draft.linkCards.map((card) => ({
					uri: card.uri,
					title: card.title,
					description: card.description,
					thumb: localUrl(card.thumbnail),
				})),
			}),
			...(context.quote && { quote: { kind: 'post' as const, post: context.quote } }),
			...(context.replyParent && { replyParent: context.replyParent }),
			...(draft.kossori && { kossori: true }),
			...((context.threadKossori ?? draft.kossori) && { threadKossori: true }),
			...(context.threadListOnly && { threadListOnly: true }),
			...(draft.article && { article: true }),
			reactions: [],
			isBot: false,
			isAffirmation: false,
			optimisticState: 'sending',
			optimisticKey: id,
		};
		this.entries = [{ id, item, objectUrls }, ...this.entries];
		if (draft.article) {
			this.blogs = [
				{
					...buildBlogDirectoryItem(item, { tags: context.articleTags ?? [] }),
					optimisticKey: id,
					optimisticState: 'sending',
				},
				...this.blogs,
			];
		}
		return id;
	}

	markCreated(id: string, result: { uri: string; cid: string }) {
		this.blogs = this.blogs.map((item) =>
			item.optimisticKey === id ? { ...item, uri: result.uri, optimisticState: 'indexing' } : item,
		);
		this.entries = this.entries.map((entry) =>
			entry.id === id
				? { ...entry, item: { ...entry.item, ...result, optimisticState: 'indexing' } }
				: entry,
		);
	}

	reconcile(items: PostView[]) {
		this.remember(items);
		const uris = new Set(items.map((item) => item.uri));
		for (const entry of this.entries) {
			if (uris.has(entry.item.uri)) entry.objectUrls.forEach(URL.revokeObjectURL);
		}
		this.entries = this.entries.filter((entry) => !uris.has(entry.item.uri));
	}

	remove(id: string) {
		this.blogs = this.blogs.filter((item) => item.optimisticKey !== id);
		const entry = this.entries.find((candidate) => candidate.id === id);
		entry?.objectUrls.forEach(URL.revokeObjectURL);
		this.entries = this.entries.filter((candidate) => candidate.id !== id);
	}
}

export const optimisticPosts = new OptimisticPosts();
