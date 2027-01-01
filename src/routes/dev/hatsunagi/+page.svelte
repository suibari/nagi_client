<script lang="ts">
	import type { ActorView, OmikujiBoardView, OmikujiPaperView } from '$lib/api/types';
	import Button from '$lib/components/Button.svelte';
	import OmikujiDialog from '$lib/components/seasonal/OmikujiDialog.svelte';
	import OmikujiEventShare from '$lib/components/seasonal/OmikujiEventShare.svelte';
	import OmikujiPaper from '$lib/components/seasonal/OmikujiPaper.svelte';
	import OmikujiRope from '$lib/components/seasonal/OmikujiRope.svelte';
	import OmikujiShake from '$lib/components/seasonal/OmikujiShake.svelte';
	import { omikujiNumber } from '$lib/seasonal/omikuji';
	import { m } from '$lib/i18n/i18n.svelte';
	import type { PageData } from './$types';

	/**
	 * 初凪を API も DB も無しで確かめる開発専用ページ。
	 * demo.local.json（おみくじの紙）があればそれを、無ければ見本を描く。
	 * 「引く前 → 結ぶ場所を選ぶ → 結んでいる途中 → 結んだあと」と「解説待ち」を切り替えて、
	 * 紐と紙の見え方を確かめる。
	 */
	let { data }: { data: PageData } = $props();
	const ready = $derived<OmikujiPaperView>(
		data.demo ?? {
			year: 2027,
			title: 'ご注文は大吉ですか？',
			items: [
				{ key: 'wish', labelJa: '願望', labelEn: 'Wishes' },
				{ key: 'love', labelJa: '恋愛', labelEn: 'Love' },
				{ key: 'study', labelJa: '学問', labelEn: 'Study' },
			],
			commentJa: '今年のあなたは、願いも恋も学びもぜんぶ追い風だよ！',
			commentStatus: 'ready',
		},
	);
	let writing = $state(false);
	const paper = $derived<OmikujiPaperView>(
		writing
			? {
					year: ready.year,
					title: ready.title,
					items: ready.items.map(({ key, labelJa, labelEn }) => ({ key, labelJa, labelEn })),
					commentStatus: 'writing',
				}
			: ready,
	);
	const me: ActorView = { did: 'did:plc:me', handle: 'me.test', displayName: 'わたし' };
	const names = [
		'あお',
		'みどり',
		'そら',
		'ゆき',
		'はる',
		'なつ',
		'あき',
		'ふゆ',
		'つき',
		'ほし',
		'うみ',
		'かぜ',
		'もも',
		'りん',
		'こはる',
		'ひなた',
		'しずく',
		'ゆず',
		'さくら',
		'すず',
		'あかり',
		'なぎ',
	];
	const others = names.map((name, i) => ({
		slot: [0, 1, 2, 3, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23][i],
		actor: { did: `did:plc:demo${i}`, handle: `demo${i}.test`, displayName: name },
	}));

	let step = $state<'before' | 'choosing' | 'tying' | 'tied'>('choosing');
	let selected = $state<number>();
	let shaking = $state(false);
	let drawnNumber = $state<number>();
	let unfold = $state(false);
	/** API の待ち時間の代わり。結果が届くまで箱を振り続けることも確かめられる。 */
	function draw() {
		shaking = true;
		drawnNumber = undefined;
		setTimeout(() => (drawnNumber = omikujiNumber(paper.title)), 900);
	}
	let opened = $state<{ paper?: OmikujiPaperView; actor?: ActorView; muted?: boolean }>();

	const board = $derived<OmikujiBoardView>({
		year: 2027,
		rows: step === 'tied' ? 4 : 3,
		knotsPerRow: 8,
		drawOpen: true,
		knots: [
			...others.slice(0, 20),
			{ slot: 22, muted: true },
			...(step === 'tied' ? [{ slot: 4, actor: me }] : []),
		],
		reservedSlots: [10],
		...(step === 'before'
			? {}
			: { mine: { paper, ...(step === 'tied' ? { slot: 4 } : {}), recordSaved: step === 'tied' } }),
	});
</script>

<div class="page">
	<div class="steps">
		<Button
			size="sm"
			variant={step === 'before' ? 'primary' : 'secondary'}
			onclick={() => (step = 'before')}>引く前</Button
		>
		<Button
			size="sm"
			variant={step === 'choosing' ? 'primary' : 'secondary'}
			onclick={() => (step = 'choosing')}>結ぶ場所を選ぶ</Button
		>
		<Button
			size="sm"
			variant={step === 'tying' ? 'primary' : 'secondary'}
			onclick={() => {
				selected = 4;
				step = 'tying';
			}}>結んでいる途中</Button
		>
		<Button
			size="sm"
			variant={step === 'tied' ? 'primary' : 'secondary'}
			onclick={() => (step = 'tied')}>結んだあと</Button
		>
		<Button
			size="sm"
			variant={writing ? 'primary' : 'secondary'}
			aria-pressed={writing}
			onclick={() => (writing = !writing)}>解説待ち</Button
		>
	</div>
	<p class="lead">{m.hatsunagiIntro()}</p>
	<section class="status">
		{#if step === 'before'}
			<Button variant="primary" size="lg" onclick={draw}>{m.hatsunagiDraw()}</Button>
		{:else if step === 'choosing' || step === 'tying'}
			<div class="own">
				<OmikujiPaper {paper} {unfold} />
				<OmikujiEventShare {paper} />
			</div>
			<p class="choose">{m.hatsunagiChoosePlace()}</p>
			<Button
				variant="primary"
				disabled={step === 'tying' || selected === undefined}
				onclick={() => (step = 'tied')}
				>{step === 'tying' ? m.hatsunagiTying() : m.hatsunagiTieHere()}</Button
			>
		{:else}
			<p>{m.hatsunagiTied()}</p>
		{/if}
	</section>
	<OmikujiRope
		{board}
		myDid={me.did}
		choosing={step === 'choosing' || step === 'tying'}
		{selected}
		onopen={(knot) =>
			(opened = knot.muted || !knot.actor ? { muted: true } : { paper, actor: knot.actor })}
		onchoose={(slot) => {
			if (step === 'choosing') selected = slot;
		}}
	/>
</div>

{#if shaking}
	<OmikujiShake
		number={drawnNumber}
		onfinish={() => {
			shaking = false;
			unfold = true;
			step = 'choosing';
		}}
	/>
{/if}

{#if opened}
	<OmikujiDialog
		paper={opened.paper}
		actor={opened.actor}
		muted={opened.muted}
		viewerDid={me.did}
		onclose={() => (opened = undefined)}
	/>
{/if}

<style>
	.page {
		display: grid;
		gap: 1rem;
		padding: 1rem;
		max-width: 760px;
	}
	.steps {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.lead {
		margin: 0;
		color: var(--text-muted);
		font-size: 0.9rem;
	}
	.status {
		display: grid;
		gap: 0.7rem;
		justify-items: center;
		text-align: center;
	}
	.own {
		display: grid;
		gap: 1.5rem;
		inline-size: min(100%, 400px);
		padding-block-end: 0.5rem;
	}
	.choose {
		margin: 0;
		font-weight: 700;
	}
</style>
