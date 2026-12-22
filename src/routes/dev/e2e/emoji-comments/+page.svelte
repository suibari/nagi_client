<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { get } from 'svelte/store';
	import type { EmojiView } from '$lib/api/types';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import EmojiComments from '$lib/components/EmojiComments.svelte';
	import { i18n } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session, type OAuthSession } from '$lib/oauth/session.svelte';

	/**
	 * えもじずかんのコメント欄（EMOJI-18〜20）を単体で確かめる枠。詳細ダイアログ（EMOJI-16）の取得に
	 * 依らずに区切り・書き込み・翻訳などを確かめるため、見出しと今の解説だけを置き、下に EmojiComments を差し込む。
	 * AppView・PDS への通信は e2e（page.route）で差し替える。
	 *
	 * ?login=1 でサインイン済みにする。?scope= でトークンの scope を差し替える（既定はコメントの権限あり）。
	 * ?explanation=0 で「今公開している解説が無い」絵文字にする。
	 */
	const maker = 'did:plc:emoji-maker';
	const emoji: EmojiView = {
		uri: `at://${maker}/blue.moji.collection.item/neko`,
		cid: 'bafy-neko',
		did: maker,
		name: ':neko:',
		url: `/api/emoji-asset/${maker}/neko/bafy-neko`,
		mediaType: 'image/png',
	};
	const explanation = {
		ja: '「ねこ」。丸くなって眠るねこの絵文字です。のんびりしたい気分や、かわいいものを見たときに使われます。',
		en: '"Neko" (cat). A cat curled up asleep, used when you feel like taking it easy or see something cute.',
	};
	const hasExplanation = $derived(page.url.searchParams.get('explanation') !== '0');
	let ready = $state(false);

	onMount(() => {
		let fake = false;
		const params = new URLSearchParams(location.search);
		const unsubscribe = oauthReady.subscribe((isReady) => {
			if (!isReady || ready) return;
			if (params.get('login') === '1' && !get(session)) {
				fake = true;
				const scope =
					params.get('scope') ??
					'atproto include:com.suibari.nagi.appviewAccess repo?collection=com.suibari.nagi.post&collection=com.suibari.nagi.emojiExplanationComment';
				session.set({
					did: 'did:plc:comment-viewer',
					fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
					getTokenInfo: async () => ({ scope }),
				} as unknown as OAuthSession);
			}
			ready = true;
		});
		return () => {
			unsubscribe();
			if (fake) session.set(null);
		};
	});
</script>

<svelte:head><title>えもじずかんのコメント E2E</title></svelte:head>

{#if ready}
	<div class="fixture">
		<div class="dialog" role="dialog" aria-labelledby="emoji-title">
			<header>
				<span class="emoji-image"><BluemojiMedia {emoji} /></span>
				<h2 id="emoji-title">{emoji.name}</h2>
			</header>
			{#if hasExplanation}
				<p class="explanation">{i18n.locale === 'en' ? explanation.en : explanation.ja}</p>
			{/if}
			<EmojiComments emojiUri={emoji.uri} {hasExplanation} />
		</div>
	</div>
{/if}

<style>
	.fixture {
		display: grid;
		place-items: start center;
		min-block-size: 100dvh;
		padding: 16px;
		background: var(--scrim);
	}
	.dialog {
		display: grid;
		gap: 16px;
		inline-size: min(100%, 520px);
		padding: 20px;
		border: 1px solid var(--line-strong);
		border-radius: var(--r-md);
		background: var(--surface-1);
		box-shadow: var(--shadow-pop);
	}
	header {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.emoji-image {
		display: inline-grid;
		inline-size: 48px;
		block-size: 48px;
	}
	h2 {
		margin: 0;
		font-size: 1.1rem;
	}
	.explanation {
		margin: 0;
		padding: 0.75rem 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		font-size: 0.92rem;
		line-height: 1.7;
	}
</style>
