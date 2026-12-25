<script lang="ts">
	import type { WrappedView } from '$lib/api/types';
	import WrappedHeader from '$lib/components/seasonal/WrappedHeader.svelte';
	import WrappedPanel from '$lib/components/seasonal/WrappedPanel.svelte';
	import WrappedReport from '$lib/components/seasonal/WrappedReport.svelte';
	import type { PageData } from './$types';

	/**
	 * ふりかえりを API も DB も無しで確かめる開発専用ページ。
	 * 同じフォルダに demo.local.json（getWrapped の本人向け応答）があればそれを、無ければ見本を描く。
	 * ?view=shared でシェアした画面（回数なし）を出す。
	 * ?buzz=one で流行語大賞を大賞だけ、?buzz=none で流行語大賞なし（SEASON-25）にする。
	 * ?buzz=legacy で代表ポスト（postUri）の無い旧結果にする。
	 * ?review=long で長い総評、?review=none で総評なしにする。
	 * ?preview=1 で公開前プレビュー（SEASON-28）の応答、?preview=generating で仮生成中にする。
	 */
	let { data }: { data: PageData } = $props();
	const sample: WrappedView = {
		year: 2026,
		actor: { did: 'did:plc:wrapped-preview', handle: 'preview.test', displayName: 'プレビュー' },
		status: 'ready',
		shared: false,
		from: '2026-07-01',
		to: '2026-12-25',
		weeks: Array.from({ length: 26 }, (_, i) => {
			const date = new Date(Date.UTC(2026, 5, 29 + i * 7)).toISOString().slice(0, 10);
			if (i % 9 === 4) return { start: date };
			const median = Math.round(Math.sin(i / 3) * 25) / 10;
			return { start: date, median, q1: median - 1, q3: median + 1.2 };
		}),
		hours: Array.from(
			{ length: 24 },
			(_, h) => Math.round((0.2 + 0.8 * Math.abs(Math.sin((h - 3) / 7))) * 100) / 100,
		),
		// 本番の botたん（getBotActor と同じ形。アバターは AppView の blob を Bluesky の CDN で縮小して読む）。
		botActor: {
			did: 'did:plc:qcwhrvzx6wmi5hz775uyi6fh',
			handle: 'bot-tan.com',
			displayName: '全肯定botたん',
			avatar:
				'/api/blob/did%3Aplc%3Aqcwhrvzx6wmi5hz775uyi6fh/bafkreiafvcttyogza65axx4kknnbgkeflgcz4abz6bcxqsbumtiyzygzjq',
			isBot: true,
		},
		buzzwords: [
			{
				term: 'ぬか床',
				postUri: 'at://did:plc:wrapped-preview/com.suibari.nagi.post/3lnukadoko000',
				comment:
					'「ぬか床」は、野菜を漬けるために毎日かき混ぜて育てるぬかのことだよ。毎朝お世話しては「今日の子は酸っぱめ」って報告してたね。ぬか床を「子」と呼ぶ愛情たっぷりの言い方がくすっとくるから、大賞に選んだよ！おめでとう！',
			},
			{
				term: 'プリン会議',
				postUri: 'at://did:plc:wrapped-preview/com.suibari.nagi.post/3lpurinkaigi0',
				comment:
					'「プリン会議」は、おやつにどのプリンを食べるか決める、あなただけの会議のことだね。コンビニのプリンを並べて真剣に悩むようすが楽しかったから選んだよ🍮',
			},
			{
				term: 'それな〜',
				postUri: 'at://did:plc:wrapped-preview/com.suibari.nagi.post/3lsorenaaaaa0',
				comment:
					'「それな〜」は、のんびり全力で同意するときの口ぐせだね。推しの新曲や友だちの名言に、まっさきに乗っかるときに使ってたよ。ゆるい語尾に共感がにじんでいるから選んだよ！',
			},
		],
		emojis: [
			{ emoji: '🎉', count: 50, weight: 3 },
			{ emoji: '🙏', count: 33, weight: 3 },
			// カスタム絵文字（解説とえもじずかんの詳細への入口。E2Eでは定義と解説を差し替える）。
			{
				emoji: ':neko:',
				emojiUri: 'at://did:plc:emoji-maker/blue.moji.collection.item/neko',
				count: 24,
				weight: 3,
			},
			{ emoji: '☀', count: 20, weight: 3 },
			{ emoji: '🍛', count: 11, weight: 3 },
			{ emoji: '🐈', count: 9, weight: 3 },
		],
		review:
			'プレビューさん、2026年も本当におつかれさま！\n\n夏はたくさん歩いて、秋はぬか床のお世話に夢中だったね。\n\n来年もいっしょにのんびり過ごそうね。',
		reviewLang: 'ja',
	};
	const longReview = [
		'プレビューさん、2026年も本当におつかれさま！今年はたくさんの投稿をありがとう。春は新しい場所に慣れるまで少し大変そうだったけど、毎日のちいさな発見を丁寧に書いてくれて、読んでいるわたしまでわくわくしたよ。',
		'夏はたくさん歩いたね。暑い日も「今日は一万歩！」って報告してくれて、そのたびに拍手してたんだ。https://example.com/very/long/link/that/should/wrap/inside/the/notebook/paper/without/overflowing みたいな長いリンクも貼ってくれたね。',
		'秋はぬか床のお世話に夢中だったね。毎朝かき混ぜて「今日の子は酸っぱめ」って教えてくれるのが楽しみだったよ。冬はこたつでのんびり、プリン会議もたくさん開いてたね。',
		'来年もいっしょにのんびり過ごそうね。',
	].join('\n\n');
	const params =
		typeof location === 'undefined' ? new URLSearchParams() : new URL(location.href).searchParams;
	const buzz = params.get('buzz');
	const reviewMode = params.get('review');
	const previewMode = params.get('preview');
	const base = $derived(data.demo ?? sample);
	const owner = $derived<WrappedView>({
		...base,
		buzzwords:
			buzz === 'none'
				? undefined
				: buzz === 'one'
					? base.buzzwords?.slice(0, 1)
					: buzz === 'legacy'
						? base.buzzwords?.map(({ term, comment }) => ({ term, comment }))
						: base.buzzwords,
		botActor: buzz === 'none' ? undefined : base.botActor,
		review:
			reviewMode === 'none' || previewMode === 'generating'
				? undefined
				: reviewMode === 'long'
					? longReview
					: base.review,
		...(previewMode
			? {
					preview: true,
					previewGeneration:
						previewMode === 'generating'
							? { state: 'generating' as const }
							: { state: 'ready' as const, generatedAt: '2026-12-25T03:00:00.000Z' },
				}
			: {}),
	});
	// AppView のシェア向けの応答と同じ形（気分と時間帯なし、回数なし）。
	const shared = $derived<WrappedView>({
		...owner,
		weeks: undefined,
		hours: undefined,
		weekdays: undefined,
		people: undefined,
		shared: true,
		emojis: owner.emojis?.map(({ emoji, emojiUri, weight }) => ({
			emoji,
			weight,
			...(emojiUri ? { emojiUri } : {}),
		})),
	});
	const mode =
		typeof location === 'undefined' ? 'owner' : new URL(location.href).searchParams.get('view');
</script>

{#if mode === 'shared'}
	<div class="page">
		<WrappedHeader view={shared} owner={false} />
		<WrappedReport view={shared} />
	</div>
{:else}
	<WrappedPanel did={owner.actor.did} demo={owner} />
{/if}

<style>
	.page {
		display: grid;
		gap: 1rem;
		padding: 1rem;
		max-width: 720px;
	}
</style>
