const DID_PATTERN = /^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$/;
const RKEY_PATTERN = /^[A-Za-z0-9._:~-]{1,512}$/;

export function isSafeDid(value: unknown): value is string {
	return typeof value === 'string' && value.length <= 256 && DID_PATTERN.test(value);
}

export function isSafeRkey(value: unknown): value is string {
	return typeof value === 'string' && value !== '.' && value !== '..' && RKEY_PATTERN.test(value);
}

const escapeAttribute = (value: string) =>
	value
		.replaceAll('&', '&amp;')
		.replaceAll('"', '&quot;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;');

function metaPattern(selector: 'property' | 'name', key: string) {
	return new RegExp(
		`<meta\\s+${selector}=["']${key.replace(':', '\\:')}["']\\s+content=["'][^"']*["']\\s*/?>`,
		'i',
	);
}

function replaceMeta(html: string, selector: 'property' | 'name', key: string, content: string) {
	const pattern = metaPattern(selector, key);
	const meta = `<meta ${selector}="${key}" content="${escapeAttribute(content)}" />`;
	return pattern.test(html)
		? html.replace(pattern, meta)
		: html.replace('</head>', `\t\t${meta}\n\t</head>`);
}

function replaceTitle(html: string, value: string) {
	const pattern = /<title>[^<]*<\/title>/i;
	const title = `<title>${escapeAttribute(value)}</title>`;
	return pattern.test(html)
		? html.replace(pattern, title)
		: html.replace('</head>', `\t\t${title}\n\t</head>`);
}

export type PostCardKind = 'post' | 'blog';
export type CardLang = 'ja' | 'en';

/** 共有リンクの `?lang=` の読み取り。en 以外は日本語。 */
export const parseCardLang = (value: unknown): CardLang => (value === 'en' ? 'en' : 'ja');
const langQuery = (lang: CardLang): Record<string, string> => (lang === 'en' ? { lang: 'en' } : {});
export const POST_ATTACHMENT_CARD_VERSION = '2';

function withImageMeta(html: string, image: string, alt: string, variableImage = false) {
	let output = replaceMeta(html, 'property', 'og:image', image);
	if (variableImage) {
		for (const key of ['og:image:type', 'og:image:width', 'og:image:height']) {
			output = output.replace(metaPattern('property', key), '');
		}
	} else {
		output = replaceMeta(output, 'property', 'og:image:type', 'image/png');
	}
	output = replaceMeta(output, 'property', 'og:image:alt', alt);
	output = replaceMeta(output, 'name', 'twitter:image', image);
	return replaceMeta(output, 'name', 'twitter:image:alt', alt);
}

/**
 * adapter-static が作った SPA shell は全URLで同一なので、動的ページだけ画像メタを差し替える。
 * script を足さないため、SvelteKit が生成した CSP hash は変更不要。
 */
export function withProfileCardMeta(html: string, did: string, lang: CardLang = 'ja') {
	// v2 は WebP アバターを直接埋め込んでいた旧画像の長期キャッシュを回避する。
	const query = new URLSearchParams({ v: '2', did, ...langQuery(lang) });
	const image = `https://nagi.suibari.com/api/profile-card?${query}`;
	return withImageMeta(
		html,
		image,
		lang === 'en' ? 'Profile card on Nagi' : 'Nagiのプロフィールカード',
	);
}

/**
 * standard.site の記事ページであることを示す。Bluesky は投稿欄に貼られた URL の HTML から
 * これを読み、document と publication の強参照を投稿へ埋めて記事カードで表示する。
 */
function withStandardSiteDocumentLink(html: string, did: string, rkey: string) {
	const href = escapeAttribute(`at://${did}/site.standard.document/${rkey}`);
	return html.replace(
		'</head>',
		`\t\t<link rel="site.standard.document" href="${href}" />\n\t</head>`,
	);
}

export function withPostCardMeta(
	html: string,
	did: string,
	rkey: string,
	kind: PostCardKind,
	lang: CardLang = 'ja',
) {
	const query = new URLSearchParams({
		v: kind === 'post' ? POST_ATTACHMENT_CARD_VERSION : '1',
		kind,
		did,
		rkey,
		...langQuery(lang),
	});
	const image = `https://nagi.suibari.com/api/post-card?${query}`;
	const alt = POST_CARD_ALT[lang][kind];
	if (kind === 'post') return withImageMeta(html, image, alt, true);
	return withStandardSiteDocumentLink(withImageMeta(html, image, alt), did, rkey);
}

/** 非公開のときの画像の見出しと、画像の代替テキスト。 */
export const POST_CARD_ALT: Record<CardLang, Record<PostCardKind, string>> = {
	ja: { post: 'Nagiのポスト', blog: 'Nagiのブログ' },
	en: { post: 'A post on Nagi', blog: 'A blog on Nagi' },
};

/**
 * アドカレのプレゼントカード（SEASON-20・23）の定型文。botたんの個別の文面が無い人に、
 * 画面のカードと共有画像で同じ文を使う。投稿・リアクション・こっそり投稿の内容や件数に触れない。
 */
export const ADVENT_PRESENT_TEXT = {
	titleJa: '12月のNagiで、いっしょに過ごせたこと',
	titleEn: 'Spending December together on Nagi',
	commentJa:
		'あなたがNagiにいてくれた12月が、botたんにはうれしいプレゼントだったよ。ありがとう、メリークリスマス！',
	commentEn:
		'Having you here on Nagi this December was a lovely present for Bot-tan. Thank you, and Merry Christmas!',
} as const;

export type AdventPresentText = {
	titleJa: string;
	titleEn: string;
	commentJa: string;
	commentEn: string;
};

/** プレゼントカードの文（SEASON-23）。AppView が返した個別の文面がそろっていればそれ、無ければ定型文。 */
export function adventPresentText(message?: Partial<AdventPresentText> | null): AdventPresentText {
	const { titleJa, titleEn, commentJa, commentEn } = message ?? {};
	return titleJa && titleEn && commentJa && commentEn
		? { titleJa, titleEn, commentJa, commentEn }
		: ADVENT_PRESENT_TEXT;
}

/** プレゼントカードの公開URLの値（`?present=`）。英数字と - _ だけ。DID やハンドルは通さない。 */
export function parseAdventPresentToken(value: unknown): string | undefined {
	return typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value) ? value : undefined;
}

/**
 * アドカレのカードのリンク（/advent?day=N）。画像はその日のカードそのもの。
 * プレゼントカードのリンク（/advent?present=値）は、画像を受け取った人のプレゼントカードにする。
 * 本文は AppView を引かずに作れる範囲（日付）だけにする。
 */
export function withAdventCardMeta(
	html: string,
	day: number | undefined,
	year: number,
	lang: 'ja' | 'en' = 'ja',
	present?: string,
) {
	const en = lang === 'en';
	const title = present
		? en
			? 'A Christmas present from Bot-tan'
			: 'botたんからのクリスマスプレゼント'
		: en
			? day
				? `Nagi Advent Calendar: the card for December ${day}`
				: 'Nagi Advent Calendar'
			: day
				? `Nagiアドベントカレンダー 12月${day}日のカード`
				: 'Nagiアドベントカレンダー';
	const description = en
		? 'From December 1 to 24, Bot-tan picks one happy thing from everyone’s posts each day and turns it into a Christmas card. On the 25th, ornaments light up for everyone who came to Nagi in December.'
		: '12月1日から24日まで、botたんが皆さんのポストから嬉しいものを毎日ひとつ選んで、クリスマスカードにしてお届けします。25日には、12月にNagiに来てくださった皆さんの飾りが灯ります。';
	let output = replaceMeta(html, 'property', 'og:title', title);
	output = replaceMeta(output, 'property', 'og:description', description);
	output = replaceMeta(output, 'name', 'description', description);
	if (!day && !present) return output;
	const query = new URLSearchParams({
		v: '2',
		year: String(year),
		...(present ? { present } : { day: String(day) }),
		...(en ? { lang: 'en' } : {}),
	});
	return withImageMeta(output, `https://nagi.suibari.com/api/advent-card?${query}`, title);
}

/** `?day=` の読み取り。カードのある 1〜24 以外は無視する。 */
export function parseAdventDay(value: unknown): number | undefined {
	if (typeof value !== 'string' || !/^\d{1,2}$/.test(value)) return undefined;
	const day = Number(value);
	return day >= 1 && day <= 24 ? day : undefined;
}

/** カードの年（JST）。1月のうちは前年のカレンダーを指す。 */
export function adventYearAt(now = Date.now()): number {
	const date = new Date(now + 9 * 60 * 60_000);
	return date.getUTCMonth() === 0 ? date.getUTCFullYear() - 1 : date.getUTCFullYear();
}

/** ふりかえりのリンクのタイトル（SEASON-07）。名前が無ければ名前なしの形にする。 */
export function wrappedCardTitle(year: number, lang: CardLang = 'ja', displayName?: string) {
	const name = displayName?.replace(/\s+/g, ' ').trim();
	if (lang === 'en') return name ? `${name}'s ${year} on Nagi` : `${year} on Nagi: a look back`;
	return name ? `${name}の${year}年のふりかえり` : `Nagiの${year}年のふりかえり`;
}

/**
 * シェアしたふりかえりのリンク（/wrapped/:did/:year、SEASON-07）。
 * 名前は呼び出し側が AppView から取れたときだけ渡す。シェアしていなければ画像関数が既定の画像を返す。
 */
export function withWrappedCardMeta(
	html: string,
	did: string,
	year: number,
	lang: CardLang = 'ja',
	displayName?: string,
) {
	const en = lang === 'en';
	const title = wrappedCardTitle(year, lang, displayName);
	const description = en
		? 'Bot-tan put together a look back at a year on Nagi.'
		: 'botたんが、Nagiでの1年をまとめたよ。';
	let output = replaceMeta(html, 'property', 'og:title', title);
	output = replaceMeta(output, 'property', 'og:description', description);
	output = replaceMeta(output, 'name', 'description', description);
	const query = new URLSearchParams({ v: '1', did, year: String(year), ...langQuery(lang) });
	return withImageMeta(output, `https://nagi.suibari.com/api/wrapped-card?${query}`, title);
}

/** 初凪のリンクの文。おみくじ1枚のページと初凪のページで同じ文を使う。 */
function omikujiCardText(year: number, lang: CardLang) {
	const en = lang === 'en';
	return {
		title: en
			? `Hatsunagi ${year}: a fortune tied on Nagi`
			: `初凪 ${year} — Nagiに結ばれたおみくじ`,
		description: en
			? 'Draw an omikuji fortune and tie it on the rope. Everyone can read the fortunes tied here.'
			: 'おみくじを引いて、好きな場所に結ぼう。結ばれたおみくじは、みんなで読めるよ。',
	};
}

/**
 * 初凪のページ（/hatsunagi、SEO-22）。shell には title と og:url が無いので、ここで入れる。
 * 画像は shell の既定のまま使う。
 */
export function withHatsunagiCardMeta(html: string, year: number, lang: CardLang = 'ja') {
	const { title, description } = omikujiCardText(year, lang);
	let output = replaceTitle(html, title);
	output = replaceMeta(output, 'name', 'description', description);
	output = replaceMeta(output, 'property', 'og:title', title);
	output = replaceMeta(output, 'property', 'og:description', description);
	output = replaceMeta(output, 'property', 'og:url', 'https://nagi.suibari.com/hatsunagi');
	output = replaceMeta(output, 'name', 'twitter:title', title);
	return replaceMeta(output, 'name', 'twitter:description', description);
}

/** 結ばれたおみくじのリンク（/hatsunagi/:did、SEASON-12）。控えを消したら画像は既定に戻る。 */
export function withOmikujiCardMeta(
	html: string,
	did: string,
	year: number,
	lang: 'ja' | 'en' = 'ja',
) {
	const en = lang === 'en';
	const { title, description } = omikujiCardText(year, lang);
	let output = replaceMeta(html, 'property', 'og:title', title);
	output = replaceMeta(output, 'property', 'og:description', description);
	output = replaceMeta(output, 'name', 'description', description);
	const query = new URLSearchParams({
		v: '1',
		did,
		year: String(year),
		...(en ? { lang: 'en' } : {}),
	});
	return withImageMeta(output, `https://nagi.suibari.com/api/omikuji-card?${query}`, title);
}

/** `/wrapped/:did/:year` の年。 */
export function parseSeasonalYear(value: unknown, min: number): number | undefined {
	if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return undefined;
	const year = Number(value);
	return year >= min && year <= 2100 ? year : undefined;
}

/** おみくじの年（JST の暦年）。 */
export function omikujiYearAt(now = Date.now()): number {
	return new Date(now + 9 * 60 * 60_000).getUTCFullYear();
}
