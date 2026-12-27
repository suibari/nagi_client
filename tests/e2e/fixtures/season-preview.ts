import type { Page } from '@playwright/test';

// SEASON-28 の合成データ。運営者かどうかはサーバーの判定なので、ここでは閲覧者の DID で決める。
export const OPERATOR = 'did:plc:season-preview-operator';
export const OTHER = 'did:plc:season-preview-other';

export const BEFORE_WRAPPED = new Date('2026-12-25T12:00:00+09:00');
export const AFTER_WRAPPED = new Date('2026-12-26T10:00:00+09:00');
export const AFTER_HATSUNAGI = new Date('2027-01-02T10:00:00+09:00');

const actor = (did: string) => ({ did, handle: 'preview.test', displayName: '運営プレビュー' });

/** 結果の行がまだ無いときのプレビューの集計（ready）。総評・流行語大賞は wrappedGeneration で足す。 */
export const wrappedView = (did: string) => ({
	year: 2026,
	actor: actor(did),
	status: 'ready',
	shared: false,
	from: '2026-07-01',
	to: '2026-12-25',
	weeks: Array.from({ length: 26 }, (_, i) => {
		const start = new Date(Date.UTC(2026, 5, 29 + i * 7)).toISOString().slice(0, 10);
		if (i % 9 === 4) return { start };
		const median = Math.round(Math.sin(i / 3) * 25) / 10;
		return { start, median, q1: median - 1, q3: median + 1.2 };
	}),
	hours: Array.from(
		{ length: 24 },
		(_, h) => Math.round((0.2 + 0.8 * Math.abs(Math.sin((h - 3) / 7))) * 100) / 100,
	),
	weekdays: [0.6, 0.5, 0.7, 0.4, 0.8, 1, 0.9],
	emojis: [
		{ emoji: '🎉', count: 50, weight: 3 },
		{ emoji: '🙏', count: 33, weight: 3 },
		{ emoji: '☀', count: 20, weight: 2 },
		{ emoji: '🍛', count: 11, weight: 2 },
		{ emoji: '🐈', count: 9, weight: 1 },
	],
});

export const GENERATED_AT = '2026-12-25T03:01:00.000Z';
export const REVIEW = '合成の1年でした。カレーをつくった日のことを、botたんはよく覚えているよ。';
export const BUZZWORD = '合成カレー';

/** 仮生成（SEASON-28）の状態ごとの応答の差分。ready は総評と流行語大賞と生成日時を持つ。 */
export const wrappedGeneration = {
	generating: { previewGeneration: { state: 'generating' } },
	regenerating: {
		previewGeneration: { state: 'generating', generatedAt: GENERATED_AT },
		review: REVIEW,
		reviewLang: 'ja',
		buzzwords: [{ term: BUZZWORD, comment: 'まいにち作りたくなる言葉だね。' }],
		botActor: { did: 'did:plc:bot', handle: 'bot.test', displayName: 'botたん' },
	},
	ready: {
		previewGeneration: { state: 'ready', generatedAt: GENERATED_AT },
		review: REVIEW,
		reviewLang: 'ja',
		buzzwords: [{ term: BUZZWORD, comment: 'まいにち作りたくなる言葉だね。' }],
		botActor: { did: 'did:plc:bot', handle: 'bot.test', displayName: 'botたん' },
	},
	failed: { previewGeneration: { state: 'failed' } },
} as const;
export type WrappedGenerationStep = keyof typeof wrappedGeneration;

const paper = (title: string, items: [string, string, string][]) => ({
	year: 2027,
	title,
	items: items.map(([key, labelJa, labelEn]) => ({ key, labelJa, labelEn })),
	commentJa: '（プレビュー用のダミーのおみくじです）',
	commentEn: '(A dummy fortune for preview)',
	commentStatus: 'ready',
});

export const previewPaper = paper('合成大吉', [
	['wish', '願望', 'Wishes'],
	['love', '恋愛', 'Love'],
	['study', '学問', 'Study'],
]);
export const dummyPaper = paper('合成中吉', [
	['travel', '旅行', 'Travel'],
	['health', '健康', 'Health'],
]);
const DUMMY_SLOTS = [0, 2, 3, 5, 8, 9, 11, 14, 17, 18, 20, 22];

export const previewBoard = {
	year: 2027,
	rows: 3,
	knotsPerRow: 8,
	drawOpen: false,
	knots: DUMMY_SLOTS.map((slot) => ({ slot, dummy: true, paper: dummyPaper })),
	reservedSlots: [],
	preview: true,
	previewPaper,
	// サーバーが誤って結んだ紙を返しても、プレビューでは控えを読みも書きもしない（SEASON-28）。
	mine: { paper: previewPaper, slot: 1, recordSaved: true },
};

const emptyBoard = (year: number, drawOpen: boolean) => ({
	year,
	rows: 3,
	knotsPerRow: 8,
	drawOpen,
	knots: [],
	reservedSlots: [],
});

export type Call = { method: string; search: URLSearchParams; httpMethod: string; body?: string };

/** 季節イベントの書き込み（シェア・既読・引く・結ぶ・PDS の控え）。プレビューでは1つも送らない。 */
export const WRITE_METHODS =
	/putWrappedShare|putPreferences|drawOmikuji|drawGuestOmikuji|tieOmikuji|ensureRecord|com\.atproto\.repo\.(createRecord|putRecord|deleteRecord|applyWrites|uploadBlob)/;

/**
 * AppView の差し替え。サーバー側の境界（bot-tan-core の seasonPreview.ts）と同じく、
 * preview は「運営者が公開前に見る」ときだけ効き、それ以外は通常の応答にする。
 */
export async function mockAppView(
	page: Page,
	{
		now,
		viewer,
		generation = ['generating', 'ready'],
	}: {
		now: Date;
		viewer?: string;
		/** プレビューの getWrapped が順に返す仮生成の状態。最後のものを繰り返す。 */
		generation?: WrappedGenerationStep[];
	},
) {
	const calls: Call[] = [];
	let previewReads = 0;
	const operator = viewer === OPERATOR;
	const beforeWrapped = now.getTime() < Date.parse('2026-12-26T00:00:00+09:00');
	const december = now.getTime() < Date.parse('2027-01-01T00:00:00+09:00');
	await page.route('**/xrpc/**', async (route) => {
		const url = new URL(route.request().url());
		const method = url.pathname.split('/').pop() ?? '';
		calls.push({
			method,
			search: url.searchParams,
			httpMethod: route.request().method(),
			body: route.request().postData() ?? undefined,
		});
		const preview = url.searchParams.get('preview') === '1';
		if (method === 'com.suibari.nagi.getPreferences')
			return route.fulfill({
				json: {
					readPositions: [],
					emojiFavorites: [],
					feedTabs: [],
					featureSwitches: { activityAnalysis: true },
					seasonalSeen: [],
					...(beforeWrapped ? {} : { wrappedReadyYear: 2026 }),
				},
			});
		if (method === 'com.suibari.nagi.getWrapped') {
			if (url.searchParams.get('actor') !== viewer)
				return route.fulfill({ status: 404, json: { error: 'NotFound' } });
			if (!beforeWrapped) return route.fulfill({ json: wrappedView(viewer!) });
			if (preview && operator) {
				const step = generation[Math.min(previewReads, generation.length - 1)];
				previewReads += 1;
				return route.fulfill({
					json: { ...wrappedView(viewer!), preview: true, ...wrappedGeneration[step] },
				});
			}
			return route.fulfill({ status: 404, json: { error: 'NotFound' } });
		}
		if (method === 'com.suibari.nagi.getOmikujiBoard') {
			const year = Number(url.searchParams.get('year') || (december ? 2026 : 2027));
			if (december && year === 2027 && preview && operator)
				return route.fulfill({ json: previewBoard });
			if (december && year === 2027)
				return route.fulfill({ status: 400, json: { error: 'InvalidRequest' } });
			return route.fulfill({ json: emptyBoard(year, !december) });
		}
		return route.fulfill({
			json: { items: [], folders: [], uris: [], drafts: [], hasMore: false, feed: [] },
		});
	});
	return calls;
}
