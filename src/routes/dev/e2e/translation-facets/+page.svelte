<script lang="ts">
	import type { EmojiView, PostView } from '$lib/api/types';
	import { parsePostText } from '$lib/atproto/facets';
	import ChatBubble from '$lib/components/ChatBubble.svelte';

	/**
	 * 訳文へ絵文字とメンションを当て直す表示（I18N-05）の確認用。訳文と絵文字の画像は e2e で差し替える。
	 */
	const did = 'did:plc:translation-facets';
	const emoji = (name: string): EmojiView => ({
		uri: `at://did:plc:emoji-maker/blue.moji.collection.item/${name}`,
		cid: `bafy-${name}`,
		did: 'did:plc:emoji-maker',
		name: `:${name}:`,
		url: `/api/emoji-asset/${name}`,
		mediaType: 'image/png',
	});
	const mention = { did: 'did:plc:alice', handle: 'alice.nagi.example' };

	/** source の中の token の出現（0始まりの nth 番目）を選択として返す。 */
	function at(source: string, token: string, nth = 0) {
		let start = -1;
		for (let i = 0; i <= nth; i++) start = source.indexOf(token, start + 1);
		return { start, end: start + token.length };
	}

	function post(key: string, source: string, extra: Partial<PostView> = {}): PostView {
		const parsed = parsePostText(
			source,
			source.includes('@alice.nagi.example')
				? [{ ...at(source, '@alice.nagi.example'), ...mention }]
				: [],
			[
				...(source.includes(':neko:') ? [{ ...at(source, ':neko:'), emoji: emoji('neko') }] : []),
				...(source.includes(':usagi:')
					? [{ ...at(source, ':usagi:'), emoji: emoji('usagi') }]
					: []),
			],
		);
		return {
			uri: `at://${did}/com.suibari.nagi.post/${key}`,
			cid: `bafy-${key}`,
			author: { did, handle: 'writer.nagi.example', displayName: '書く人' },
			text: parsed.text,
			facets: parsed.facets,
			langs: ['ja'],
			createdAt: '2026-12-18T05:25:00.000Z',
			indexedAt: '2026-12-18T05:25:00.000Z',
			reactions: [],
			isBot: false,
			isAffirmation: false,
			...extra,
		};
	}

	// 1つ目の :neko: と :usagi: だけが facet 付き。2つ目の :neko: は文字で書いたもの。
	const posts = [
		post(
			'emoji',
			'@alice.nagi.example さん、:neko: と :usagi: の絵文字を作りました！文字で書いた :neko: はそのままです。',
		),
		post('article', '# 公園の散歩\n\n今日は :usagi: と :neko: で公園へ行きました。', {
			uri: `at://${did}/site.standard.document/article`,
			article: true,
		}),
	];
</script>

<svelte:head><title>訳文の絵文字 E2E</title></svelte:head>

<section class="timeline">
	{#each posts as item (item.uri)}
		<div data-testid={item.uri.split('/').pop()}>
			<ChatBubble post={item} displayOnly />
		</div>
	{/each}
</section>

<style>
	.timeline {
		padding-block: 24px;
	}
</style>
