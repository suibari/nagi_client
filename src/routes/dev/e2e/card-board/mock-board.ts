import type {
	CardBoardEntry,
	CardBoardView,
	DonateCardsResult,
	DonatedCard,
	TakeBoardCardResult,
} from '$lib/api/types';

type CardRef = { volume: number; id: number };
type Fetch = (url: string | URL, init?: RequestInit) => Promise<Response>;

/**
 * AppView を立てずにボードを触って確かめるための、ページ内だけのボード（?mock）。
 * 置く・受け取る・ほしいの付け外しを手元の状態に反映し、再読み込みで初期状態に戻る。
 * それ以外の XRPC はそのまま本物の fetch へ流す。
 */
export function createMockBoardFetch(initial: CardBoardView, realFetch: Fetch): Fetch {
	const board: CardBoardView = structuredClone(initial);
	const same = (entry: CardBoardEntry, card: CardRef) =>
		entry.card.volume === card.volume && entry.card.id === card.id;
	const json = (body: unknown) =>
		new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
	const refresh = () => {
		for (const entry of board.cards) {
			entry.canTake = !entry.card.owned && entry.available && board.balance >= entry.price;
		}
	};
	const give = (entry: CardBoardEntry, quantity: number): DonatedCard => {
		entry.donatable = Math.max(0, entry.donatable - quantity);
		entry.bulkDonatable = Math.max(0, (entry.bulkDonatable ?? 0) - quantity);
		entry.card.duplicateCount = Math.max(1, (entry.card.duplicateCount ?? 1) - quantity);
		board.balance += entry.zenny * quantity;
		return {
			volume: entry.card.volume,
			id: entry.card.id,
			rarity: entry.card.rarity,
			quantity,
			zenny: entry.zenny * quantity,
		};
	};

	return async (url, init) => {
		const href = String(url);
		const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
		if (href.includes('com.suibari.nagi.getCardBoard')) {
			refresh();
			return json(board);
		}
		if (href.includes('com.suibari.nagi.putCardWant')) {
			const entry = board.cards.find((e) => same(e, body.card));
			if (entry) entry.wanted = body.wanted;
			return json({ wanted: body.wanted });
		}
		if (href.includes('com.suibari.nagi.donateCards')) {
			const donated =
				body.mode === 'single'
					? board.cards.filter((e) => same(e, body.card) && e.donatable > 0).map((e) => give(e, 1))
					: board.cards
							.filter((e) => (e.bulkDonatable ?? 0) > 0)
							.map((e) => give(e, e.bulkDonatable ?? 0));
			const result: DonateCardsResult = {
				donated,
				earned: donated.reduce((sum, d) => sum + d.zenny, 0),
				balance: board.balance,
			};
			return json(result);
		}
		if (href.includes('com.suibari.nagi.takeBoardCard')) {
			const entry = board.cards.find((e) => same(e, body.card));
			if (!entry) return realFetch(url, init);
			board.balance -= entry.price;
			entry.card = {
				...entry.card,
				owned: true,
				duplicateCount: 1,
				drawnTotal: 1,
				instanceId: `mock-${entry.card.id}`,
				acquiredAt: new Date().toISOString(),
				receivedFrom: { kind: 'anonymous' },
			};
			entry.wanted = false;
			refresh();
			const result: TakeBoardCardResult = {
				card: entry.card,
				paid: entry.price,
				balance: board.balance,
			};
			return json(result);
		}
		return realFetch(url, init);
	};
}
