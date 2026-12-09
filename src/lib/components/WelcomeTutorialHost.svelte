<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { blueskyBridgeOffer } from '$lib/bluesky-bridge/offer.svelte';
	import { untrack } from 'svelte';
	import { postedSignal } from '$lib/feed/posted-signal.svelte';
	import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import BlueskyBridgeDialog from './BlueskyBridgeDialog.svelte';
	import WelcomeTutorialDialog from './WelcomeTutorialDialog.svelte';

	/*
	 * 「Nagiのはじめかた」の進捗をアプリ全体で拾う。対象外のユーザー（記録が無い）では
	 * markDone は何もしないので、ここでは条件を分けずに合図だけ流す。
	 * 絵文字の送信は ReactionBar が直接 markDone('reaction') を呼ぶ。
	 */
	$effect(() => {
		welcomeTutorial.load($session?.did);
		blueskyBridgeOffer.load($session?.did);
	});

	/**
	 * 引き継ぎの案内（PROFILE-09）に答えたら、チュートリアルへ進む。フォローの取り込みを選んだときは
	 * 取り込みの画面を優先し、チュートリアルはフィードの入口から開いてもらう。
	 */
	function closeBridge(next: 'tutorial' | 'follows') {
		blueskyBridgeOffer.answer();
		if (next === 'follows') {
			welcomeTutorial.close();
			void goto('/settings/bluesky-bridge?follows=1');
		} else welcomeTutorial.show();
	}

	// 投稿の合図はカウンタなので、マウント時点の値は「済んだ」扱いにしない。
	let postedBaseline = untrack(() => postedSignal.count);
	$effect(() => {
		const count = postedSignal.count;
		if (count === postedBaseline) return;
		postedBaseline = count;
		welcomeTutorial.markDone('post');
	});

	// 感情グラフは /diary の月間アクティビティ（既定のタブ）にある。年表タブは数えない。
	$effect(() => {
		if (page.url.pathname === '/diary' && page.url.searchParams.get('tab') !== 'chronicle')
			welcomeTutorial.markDone('mood');
	});
</script>

{#if blueskyBridgeOffer.open}
	<BlueskyBridgeDialog onclose={closeBridge} />
{:else if welcomeTutorial.open}
	<WelcomeTutorialDialog />
{/if}
