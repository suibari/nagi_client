import {
	adventYearAt,
	parseAdventPresentToken,
	parseCardLang,
	isSafeDid,
	omikujiYearAt,
	parseSeasonalYear,
	withHatsunagiCardMeta,
	withOmikujiCardMeta,
	withWrappedCardMeta,
	isSafeRkey,
	parseAdventDay,
	withAdventCardMeta,
	withPostCardMeta,
	withProfileCardMeta,
} from '../src/lib/og/html.js';

export type SpaQuery = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const APPVIEW_ORIGIN = 'https://nagi-api.suibari.com';
/** リンクカードの取得側（Bluesky・X など）が待てる範囲に収める。 */
const WRAPPED_NAME_TIMEOUT_MS = 1_500;

/**
 * シェアしたふりかえりの本人の表示名。シェアしていない・失敗・時間切れは undefined にし、
 * タイトルを名前なしの形へ落とす（SEASON-07）。宛先は固定の AppView で、did と year は検証済み。
 */
export async function loadWrappedDisplayName(
	did: string,
	year: number,
): Promise<string | undefined> {
	try {
		const query = new URLSearchParams({ actor: did, year: String(year) });
		const response = await fetch(`${APPVIEW_ORIGIN}/xrpc/com.suibari.nagi.getWrapped?${query}`, {
			headers: { Accept: 'application/json' },
			signal: AbortSignal.timeout(WRAPPED_NAME_TIMEOUT_MS),
		});
		if (!response.ok) return undefined;
		const body = (await response.json()) as {
			status?: unknown;
			actor?: { displayName?: unknown };
		};
		const name = body.actor?.displayName;
		return body.status === 'ready' && typeof name === 'string' ? name : undefined;
	} catch {
		return undefined;
	}
}

const html = (status: number, body: string | null, headers: Record<string, string> = {}) =>
	new Response(body, {
		status,
		// 本文のない SPA shell だけを検索から除外する。ブログの生成済み HTML は
		// 静的ファイルの配信が優先され、ここを通らないため索引可能なまま。
		headers: { 'X-Robots-Tag': 'noindex, follow', ...headers },
	});

/**
 * 共有URLのSPA shellにOGPを差し込む。shellの取得は配信先ごとに渡す
 * （Vercelは VERCEL_URL の /200、Workerは静的アセットの /200）。
 */
export async function renderSpa(
	method: string | undefined,
	query: SpaQuery,
	loadShell: () => Promise<Response>,
): Promise<Response> {
	if (method !== 'GET' && method !== 'HEAD') return html(405, null);
	const kind = first(query.kind);
	const advent = kind === 'advent';
	const hatsunagi = kind === 'hatsunagi';
	const did = first(query.did);
	if (!advent && !hatsunagi && !isSafeDid(did)) return html(404, null);
	const wrappedYear = kind === 'wrapped' ? parseSeasonalYear(first(query.year), 2026) : undefined;
	if (kind === 'wrapped' && !wrappedYear) return html(404, null);
	const omikujiYear =
		kind === 'omikuji'
			? (parseSeasonalYear(first(query.year), 2027) ?? omikujiYearAt())
			: undefined;
	const rkey = first(query.rkey);
	const postKind = kind === 'post' || kind === 'blog' ? kind : undefined;

	// shell の取得と並べて待つ。HEAD は本文を返さないので引かない。
	const wrappedName =
		wrappedYear && method === 'GET' ? loadWrappedDisplayName(did!, wrappedYear) : undefined;
	try {
		const shell = await loadShell();
		if (!shell.ok) throw new Error(`SPA shell returned ${shell.status}`);
		const lang = parseCardLang(first(query.lang));
		const body = wrappedYear
			? withWrappedCardMeta(await shell.text(), did!, wrappedYear, lang, await wrappedName)
			: omikujiYear
				? withOmikujiCardMeta(await shell.text(), did!, omikujiYear, lang)
				: hatsunagi
					? withHatsunagiCardMeta(await shell.text(), omikujiYearAt(), lang)
					: advent
						? withAdventCardMeta(
								await shell.text(),
								parseAdventDay(first(query.day)),
								adventYearAt(),
								lang,
								parseAdventPresentToken(first(query.present)),
							)
						: postKind && isSafeRkey(rkey)
							? withPostCardMeta(await shell.text(), did!, rkey, postKind, lang)
							: withProfileCardMeta(await shell.text(), did!, lang);
		return html(200, method === 'HEAD' ? null : body, {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400',
		});
	} catch (error) {
		console.error('Failed to render dynamic OGP shell:', error);
		// 静的 shell の取得だけが失敗した場合は従来の /200 へ戻す。
		// 通常は到達しないが、OGP補助の一時障害を固定HTMLより優先しない。
		return html(307, null, { Location: '/200' });
	}
}
