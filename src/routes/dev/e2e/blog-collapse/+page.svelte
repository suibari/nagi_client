<script lang="ts">
	import type { PostImage, PostView } from '$lib/api/types';
	import { inlineImageUrl } from '$lib/blog/inlineImages';
	import ChatBubble from '$lib/components/ChatBubble.svelte';

	const did = 'did:plc:blog-collapse';
	const image = (index: number): PostImage => ({
		url: `/api/blob/${did}/image${index}`,
		alt: `画像${index}`,
		aspectRatio: { width: 2000, height: 1200 },
	});
	const images = (count: number) => Array.from({ length: count }, (_, index) => image(index + 1));
	const line = (index: number) => `![](${inlineImageUrl(did, `image${index}`)})`;
	const lines = (count: number, from = 1) =>
		Array.from({ length: count }, (_, index) => line(index + from));

	function post(key: string, text: string, extra: Partial<PostView> = {}): PostView {
		return {
			uri: `at://${did}/site.standard.document/${key}`,
			cid: `bafy-${key}`,
			author: { did, handle: 'blog.example', displayName: 'ブログを書く人' },
			text,
			article: true,
			createdAt: '2026-12-16T05:25:00.000Z',
			indexedAt: '2026-12-16T05:25:00.000Z',
			reactions: [],
			isBot: false,
			isAffirmation: false,
			...extra,
		};
	}
	const long = Array.from({ length: 12 }, (_, index) => `${index + 1}行目の本文です。`).join('\n');
	const plain = (key: string, text: string, extra: Partial<PostView>) =>
		post(key, text, {
			uri: `at://${did}/com.suibari.nagi.post/${key}`,
			article: undefined,
			...extra,
		});
	const posts = [
		post('inline13', `# 画像だけの記事\n\n${lines(13).join('\n')}`, { images: images(13) }),
		post('inline-spaced', `# 空行をはさむ記事\n\n${lines(5).join('\n\n')}`, {
			images: images(5),
		}),
		post(
			'captions',
			`# 説明と画像が交互の記事\n\n${lines(6)
				.map((value, index) => `${index + 1}枚目の説明です。\n${value}`)
				.join('\n')}`,
			{ images: images(6) },
		),
		post('cover-inline', `# カバーのある記事\n\n短い本文です。\n${lines(3, 2).join('\n')}`, {
			images: images(4),
		}),
		post('cover-loose', '# 本文に画像を置いていない記事\n\n短い本文です。', { images: images(5) }),
		post('cover-only', '# カバーだけの記事\n\n短い本文です。', { images: images(1) }),
		post('inline-one', `# 画像が1枚の記事\n\n短い本文です。\n${line(1)}`, { images: images(1) }),
		post('text-short', '# 短い記事\n\n1行目です。\n2行目です。\n3行目です。\n4行目です。'),
		post('text-long', `# 長い記事\n\n${long}\n${line(1)}`, { images: images(1) }),
		plain('normal4', '画像4枚の通常投稿です。', { images: images(4) }),
		plain('trilines', '1行目\n2行目\n3行目', {
			images: images(3),
			trilines: {
				lines: [0, 1, 2].map((imageIndex) => ({ text: `${imageIndex + 1}行目`, imageIndex })),
			},
		}),
	];
</script>

<svelte:head><title>ブログの折りたたみ E2E</title></svelte:head>

<section class="timeline">
	{#each posts as item (item.uri)}
		<div data-testid={item.uri.split('/').pop()}>
			<ChatBubble post={item} displayOnly />
		</div>
	{/each}
	<div data-testid="translated">
		<ChatBubble
			post={post('translated', `# Photos\n\n${lines(4).join('\n')}`, { images: images(4) })}
			translatedText={`# 写真の記事\n\n${lines(4).join('\n')}`}
			displayOnly
		/>
	</div>
</section>

<style>
	.timeline {
		padding-block: 24px;
	}
</style>
