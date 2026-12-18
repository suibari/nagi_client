<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import CardDetailDialog from '$lib/components/CardDetailDialog.svelte';
	import CardShareBoard from '$lib/components/CardShareBoard.svelte';
	import type { CardBoardView, CardView, DrawCardResult } from '$lib/api/types';
	import fixture from '../../../../../tests/e2e/fixtures/card-board.json';
	import { createMockBoardFetch } from './mock-board';

	/**
	 * おすそわけボード（CARD-07・CARD-13）と、引いた1枚がボードに並んだ画面（CARD-14）の確認用。
	 * AppView への呼び出しはそのまま fetch に流すので、E2E 側で route を差し替える。
	 * ?mock を付けると AppView なしでページ内のボードを触れる（E2E は付けずに route で差し替える）。
	 * ?draw で引いた画面（4枚目をあずけ、銀に上がる）、?tier=none|silver|gold|red|prism で見返しの詳細を開く（CARD-15）。
	 */
	const did = 'did:plc:card-board-preview';
	let ready = $state(false);
	let showDraw = $state(false);
	let detailTotal = $state<number | undefined>();
	const TIER_TOTALS: Record<string, number> = { none: 2, silver: 4, gold: 8, red: 16, prism: 32 };

	onMount(() => {
		// ローカル開発（PUBLIC_APPVIEW_DIRECT）では API が session を通らず fetch を直接呼ぶので、
		// ?mock のときはこのページにいる間だけ window.fetch を差し替える。
		const realFetch = window.fetch.bind(window);
		const mockFetch = new URLSearchParams(location.search).has('mock')
			? createMockBoardFetch(fixture as unknown as CardBoardView, (url, init) =>
					realFetch(url, init),
				)
			: undefined;
		if (mockFetch) {
			window.fetch = (input, init) =>
				input instanceof Request ? realFetch(input, init) : mockFetch(input, init);
		}
		session.set({
			did,
			fetchHandler: (url: string | URL, init?: RequestInit) =>
				mockFetch ? mockFetch(url, init) : fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		} as unknown as OAuthSession);
		const params = new URLSearchParams(location.search);
		showDraw = params.has('draw');
		detailTotal = TIER_TOTALS[params.get('tier') ?? ''];
		ready = true;
		return () => {
			if (mockFetch) window.fetch = realFetch;
			session.set(null);
		};
	});

	const card: CardView = {
		id: 1,
		volume: 1,
		rarity: 'N',
		attribute: 'light',
		atk: 600,
		def: 900,
		nameJa: '起床せし者',
		nameEn: 'Riser Who Defeated the Blanket',
		raceJa: '応援族',
		raceEn: 'Cheer',
		textJa:
			'布団という最強のフィールド魔法を、自力で突破した猛者。朝に弱いbotたんは、この者を心から尊敬している。',
		textEn:
			'A champion who broke through the strongest field spell of all: the duvet. Bot-tan, who is hopeless in the mornings, respects this one deeply.',
		owned: true,
		instanceId: 'preview',
		commentJa: 'また会えたね。今日もお布団に勝ったきみ、えらいよ。',
		commentEn: 'We meet again. You beat the duvet again today. Amazing.',
		duplicateCount: 3,
		drawnTotal: 4,
		acquiredAt: '2026-12-17T00:00:00Z',
	};
	const draw: DrawCardResult = {
		card,
		source: 'my_nagi',
		alreadyDrawn: false,
		isNew: false,
		commentPending: false,
		drawStatus: { canDraw: false, nextDrawAt: '2026-12-17T19:00:00Z' },
		drawDate: '2026-12-17',
		autoDonated: { zenny: 1, balance: 43 },
	};
</script>

{#if ready}
	<CardShareBoard {did} />
	{#if showDraw}
		<CardDetailDialog initial={card} {draw} onclose={() => (showDraw = false)} />
	{:else if detailTotal !== undefined}
		<CardDetailDialog
			initial={{ ...card, drawnTotal: detailTotal }}
			onclose={() => (detailTotal = undefined)}
		/>
	{/if}
{/if}
