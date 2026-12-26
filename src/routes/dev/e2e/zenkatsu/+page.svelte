<script lang="ts">
	import { onMount } from 'svelte';
	import { cardCollections } from '$lib/cards/collection.svelte';
	import { session, type OAuthSession } from '$lib/oauth/session.svelte';
	import ZenkatsuBoard from '$lib/components/ZenkatsuBoard.svelte';
	import ZenkatsuPlay from '$lib/components/ZenkatsuPlay.svelte';
	import type { CardAttribute, CardRarity, CardView, ZenkatsuThemeView } from '$lib/api/types';
	import { sortHand, type HandEntry } from '$lib/zenkatsu/hand-filter';
	let open = $state(false);
	let fail = $state(false);
	let submitted = $state(0);
	let board = $state(false);
	onMount(() => {
		const params = new URLSearchParams(location.search);
		if (params.has('hand')) hand = mixedHand(params.get('hand') === 'packs');
		if (!params.has('board')) return;
		const did = 'did:plc:zenkatsu-preview';
		const signIn = () => {
			session.set({
				did,
				fetchHandler: (url: string | URL, init?: RequestInit) =>
					!params.has('cards-through-network') && String(url).includes('com.suibari.nagi.getCards')
						? Promise.resolve(
								Response.json({ cards, ownedCount: cards.length, totalCount: cards.length }),
							)
						: fetch(url, init),
				getTokenInfo: async () => ({ scope: '' }),
			} as unknown as OAuthSession);
			void cardCollections.ensure(did);
		};
		// ?restore: OAuth の復元は本番では盤面より遅れて終わる。その順序を再現して、
		// 復元に伴う取り直しが一度出したお題を消さないことを確かめられるようにする。
		if (params.has('restore')) {
			board = true;
			globalThis.setTimeout(signIn, 300);
		} else {
			signIn();
			board = true;
		}
		return () => session.set(null);
	});
	const cards: CardView[] = Array.from({ length: 12 }, (_, i) => ({
		volume: 1,
		id: i + 1,
		rarity: 'R',
		attribute: 'wind',
		atk: 1200,
		def: 900,
		nameJa: `きみの味方 ${i + 1}`,
		nameEn: `Your ally ${i + 1}`,
		raceJa: 'もふもふ族',
		raceEn: 'Fluffy',
		owned: true,
		textJa: 'きみが今日ここにいる、それだけでもう十分すごいことなんだよ。',
		textEn: 'Just being here today is already something worth celebrating.',
	}));
	let hand = $state<HandEntry[]>(
		cards.map((card, i) => ({
			card,
			p: { volume: card.volume, id: card.id, available: i === 11 ? 0 : 1, restingDays: 2 },
		})),
	);
	/** ?hand=mixed は vol.1 と記念日、?hand=packs は vol.2 も混ぜる。並びは本番と同じ関数を通す。 */
	function mixedHand(packs: boolean): HandEntry[] {
		const attributes: CardAttribute[] = ['light', 'dark', 'fire', 'water', 'wind', 'earth'];
		const rarities: CardRarity[] = ['N', 'N', 'N', 'R', 'R', 'SR', 'UR', 'AAR'];
		const pack = (volume: number, count: number) =>
			Array.from({ length: count }, (_, i): HandEntry => {
				const available = i % 5 === 4 ? 0 : 1;
				return {
					p: { volume, id: i + 1, available, ...(available ? {} : { restingDays: 2 }) },
					card: {
						...cards[0],
						volume,
						id: i + 1,
						attribute: attributes[i % 6],
						rarity: rarities[i % 8],
						nameJa: `vol.${volume}の味方 ${i + 1}`,
						nameEn: `Vol. ${volume} ally ${i + 1}`,
					},
				};
			});
		const anniversary: HandEntry = {
			p: { volume: 0, id: 202614, available: 1 },
			card: {
				...cards[0],
				volume: 0,
				id: 202614,
				attribute: 'earth',
				rarity: 'UR',
				anniversary: true,
				year: 2026,
				nameJa: '記念日の味方',
				nameEn: 'Anniversary ally',
			},
		};
		return sortHand([...pack(1, 30), ...(packs ? pack(2, 50) : []), anniversary], theme.attribute);
	}
	const theme: ZenkatsuThemeView = {
		volume: 1,
		id: 1,
		themeDate: '2026-09-19',
		textJa: '今日のきみに、追い風を。',
		textEn: 'A tailwind for you today.',
		attribute: 'wind',
		tone: 'sunao',
	};
</script>

{#if board}
	<ZenkatsuBoard />
{:else}
	<button onclick={() => (open = true)}>Open game</button>
	<label><input type="checkbox" bind:checked={fail} /> Fail submission</label>
	<p data-testid="submissions">{submitted}</p>
	{#if open}
		<ZenkatsuPlay
			{hand}
			maxCards={3}
			{theme}
			onclose={() => (open = false)}
			onsubmit={async () => {
				if (fail) throw new Error('Test failure');
				submitted++;
				return 'at://did:plc:preview/tan.zenkatsu/2026-09-19';
			}}
		/>
	{/if}
{/if}
