<script lang="ts">
	import type { WrappedView } from '$lib/api/types';
	import WrappedHeader from '$lib/components/seasonal/WrappedHeader.svelte';
	import WrappedPanel from '$lib/components/seasonal/WrappedPanel.svelte';
	import WrappedReport from '$lib/components/seasonal/WrappedReport.svelte';

	/**
	 * ふりかえりを API も DB も無しで確かめる開発専用ページ。
	 * 同じフォルダに demo.local.json（getWrapped の本人向け応答）があればそれを、無ければ見本を描く。
	 * ?view=shared でシェアした画面（回数なし）を出す。
	 */
	const local = import.meta.glob<{ default: WrappedView }>('./demo.local.json', { eager: true });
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
		words: [
			{ term: 'カレー', count: 42 },
			{ term: '散歩', count: 31 },
			{ term: 'ねこ', count: 28 },
			{ term: '仕事', count: 20 },
			{ term: '映画', count: 12 },
		],
		emojis: [
			{ emoji: '🎉', count: 50 },
			{ emoji: '🙏', count: 33 },
			{ emoji: '☀', count: 20 },
			{ emoji: '🍛', count: 11 },
			{ emoji: '🐈', count: 9 },
		],
		review:
			'プレビューさん、2026年も本当におつかれさま！\n\n夏はたくさん歩いて、秋はカレーを作りまくってたね。\n\n来年もいっしょにのんびり過ごそうね。',
		reviewLang: 'ja',
	};
	const owner: WrappedView = Object.values(local)[0]?.default ?? sample;
	const shared: WrappedView = {
		...owner,
		shared: true,
		words: owner.words?.map(({ term }) => ({ term })),
		emojis: owner.emojis?.map(({ emoji, emojiUri }) => ({
			emoji,
			...(emojiUri ? { emojiUri } : {}),
		})),
	};
	const mode =
		typeof location === 'undefined' ? 'owner' : new URL(location.href).searchParams.get('view');
</script>

{#if mode === 'shared'}
	<div class="page">
		<WrappedHeader view={shared} owner={false} />
		<WrappedReport view={shared} />
	</div>
{:else}
	<WrappedPanel did={owner.actor.did} preview={owner} />
{/if}

<style>
	.page {
		display: grid;
		gap: 1rem;
		padding: 1rem;
		max-width: 720px;
	}
</style>
