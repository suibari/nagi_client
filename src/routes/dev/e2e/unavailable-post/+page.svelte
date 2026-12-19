<script lang="ts">
	import { onMount } from 'svelte';
	import type { FeedItem, PostView } from '$lib/api/types';
	import ThreadUnit from '$lib/components/ThreadUnit.svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';

	/**
	 * 表示できない投稿の印の確認用（FEED-28）。停止中のアカウントの返信と自分の投稿、削除された返信、
	 * 停止中のアカウントの投稿の引用を並べる。AppView への呼び出しは e2e で差し替える。
	 */
	const VIEWER = 'did:plc:unavailable-viewer';
	const QUIET = 'did:plc:unavailable-quiet';
	const OTHER = 'did:plc:unavailable-other';
	const names: Record<string, string> = { [VIEWER]: 'わたし', [OTHER]: 'あおい' };
	let ready = $state(false);

	const post = (did: string, rkey: string, text: string, extra: Partial<PostView> = {}) =>
		({
			uri: `at://${did}/com.suibari.nagi.post/${rkey}`,
			cid: `bafy-${rkey}`,
			author: { did, handle: `${rkey}.nagi.example`, displayName: names[did] },
			text,
			createdAt: '2026-12-19T00:00:00.000Z',
			indexedAt: '2026-12-19T00:00:00.000Z',
			reactions: [],
			isBot: false,
			isAffirmation: false,
			...extra,
		}) satisfies PostView;

	const root = post(VIEWER, 'root', '冬至のゆず湯、今年も入れた');
	const reply = (p: PostView) => ({
		...p,
		reply: {
			root: { uri: root.uri, cid: root.cid },
			parent: { uri: root.uri, cid: root.cid },
		},
	});
	const inactive = reply(
		post(QUIET, 'inactive', '', { deleted: true, unavailableReason: 'account-inactive' }),
	);
	const deleted = reply(post(OTHER, 'deleted', '', { deleted: true }));
	const mineInactive = reply(
		post(VIEWER, 'mine-inactive', '', { deleted: true, unavailableReason: 'account-inactive' }),
	);
	const quoting = reply(
		post(OTHER, 'quoting', 'この話、前にも見た気がする', {
			quote: {
				kind: 'post',
				post: post(QUIET, 'quoted', '', { deleted: true, unavailableReason: 'account-inactive' }),
			},
		}),
	);
	const item: FeedItem = {
		...quoting,
		conversation: {
			threadRootUri: root.uri,
			root,
			bubbles: [inactive, deleted, mineInactive, quoting].map((p) => ({ post: p, depth: 1 })),
			hiddenCount: 0,
			totalCount: 5,
		},
	};

	onMount(() => {
		session.set({
			did: VIEWER,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: 'atproto' }),
		} as unknown as OAuthSession);
		ready = true;
		return () => session.set(null);
	});
</script>

<svelte:head><title>表示できない投稿 E2E</title></svelte:head>

{#if ready}
	<section class="timeline"><ThreadUnit {item} collapseBotReplies={false} /></section>
{/if}
