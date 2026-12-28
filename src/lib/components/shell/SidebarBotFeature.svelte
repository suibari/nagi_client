<script lang="ts">
	import { onMount } from 'svelte';
	import { getPositiveNews } from '$lib/api/appview';
	import type { NewsView } from '$lib/api/types';
	import { i18n, localeReady } from '$lib/i18n/i18n.svelte';
	import NewsSidebarContent from '$lib/news/NewsSidebarContent.svelte';
	import { pickSidebarNews } from '$lib/news/selection';
	import { openNewsUnreadView } from '$lib/news/unread.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import { startVisiblePolling } from '$lib/polling';
	import RadioContent from '$lib/radio/RadioContent.svelte';
	import { radio } from '$lib/radio/radio.svelte';
	import HomeDigestContent from '$lib/home-digest/HomeDigestContent.svelte';
	import { homeDigest, pickSidebarFeature } from '$lib/home-digest/home-digest.svelte';

	/**
	 * 右サイドバーの botたん枠。未ackのおるすばんbotたん（FEED-33）があればそれを出し、
	 * 無いときはbotたんラジオ・botたんニュースの新しい方を1つだけ出す。ラジオとまとめはレイアウトが取得済み（サインイン時のみ）なので、
	 * ここではニュースだけ取る。ニュースは日本語表示のときだけ候補にする（NEWS-01）。
	 */

	// 右サイドバーは 1180px 未満で CSS により消える（shell.css）。見えない幅では取得しない。
	const WIDE = '(min-width: 1180px)';
	// ニュースは1日最大4回の公開なので、頻繁に取り直す必要はない。
	const NEWS_POLL_MS = 10 * 60_000;

	let wide = $state(false);
	let news = $state<NewsView>();
	let request = 0;
	// 初期化前の locale は必ず 'ja' なので、確定を待たないと英語表示でも一度取得してしまう。
	const newsEnabled = $derived(localeReady() && i18n.locale === 'ja');

	async function loadNews() {
		if (!newsEnabled || !wide || !$oauthReady) return;
		const id = ++request;
		const did = $session?.did;
		try {
			const page = await getPositiveNews(i18n.locale);
			if (id !== request) return;
			// 既読は進めない（ここで進めると /news の未読が見ないうちに消える）。順位づけにだけ使う。
			news = pickSidebarNews(page, openNewsUnreadView(did));
		} catch {
			// 取れなかったときはラジオだけ（あれば）出す。次のポーリングで取り直す。
		}
	}

	// アカウント・言語が変わったら取り直す。日本語以外では取得しない。
	$effect(() => {
		void $session?.did;
		if (!newsEnabled) {
			// 取得中の応答も捨てる。
			request++;
			news = undefined;
			return;
		}
		if (!wide || !$oauthReady) return;
		news = undefined;
		void loadNews();
	});

	onMount(() => {
		const query = matchMedia(WIDE);
		wide = query.matches;
		const onChange = () => (wide = query.matches);
		query.addEventListener('change', onChange);
		const stop = startVisiblePolling(() => void loadNews(), NEWS_POLL_MS, { onReturn: true });
		return () => {
			query.removeEventListener('change', onChange);
			stop();
		};
	});

	const shown = $derived(
		pickSidebarFeature({
			digest: homeDigest.digest?.coveredUntil,
			radio: radio.track?.publishedAt,
			news: news?.createdAt,
		}),
	);
</script>

{#if shown === 'digest' && homeDigest.digest}
	<HomeDigestContent digest={homeDigest.digest} />
{:else if shown === 'news' && news}
	<NewsSidebarContent {news} />
{:else if shown === 'radio' && radio.track}
	<RadioContent track={radio.track} />
{/if}
