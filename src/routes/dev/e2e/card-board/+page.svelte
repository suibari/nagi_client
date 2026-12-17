<script lang="ts">
	import { onMount } from 'svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import CardDetailDialog from '$lib/components/CardDetailDialog.svelte';
	import CardShareBoard from '$lib/components/CardShareBoard.svelte';
	import type { CardView, DrawCardResult } from '$lib/api/types';

	/**
	 * おすそわけボード（CARD-07・CARD-13）と、引いた1枚がボードに並んだ画面（CARD-14）の確認用。
	 * AppView への呼び出しはそのまま fetch に流すので、E2E 側で route を差し替える。
	 * ?draw で引いた画面を開く。
	 */
	const did = 'did:plc:card-board-preview';
	let ready = $state(false);
	let showDraw = $state(false);

	onMount(() => {
		session.set({
			did,
			fetchHandler: (url: string | URL, init?: RequestInit) => fetch(url, init),
			getTokenInfo: async () => ({ scope: '' }),
		} as unknown as OAuthSession);
		showDraw = new URLSearchParams(location.search).has('draw');
		ready = true;
		return () => session.set(null);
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
	{/if}
{/if}
