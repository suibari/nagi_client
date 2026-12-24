import { ImageResponse } from '@vercel/og';
import React from 'react';
import { CARD_HEIGHT, CARD_WIDTH } from '../../src/lib/card/design.js';
import { isSafeDid } from '../../src/lib/og/html.js';
import { CLOUD_EMOJI_PX, layoutEmojis } from '../../src/lib/og/cloud.js';
import {
	absoluteAvatar,
	appViewJson,
	fallback,
	first,
	flatten,
	initials,
	loadFonts,
	type FunctionRequest,
	type ImageFunctionResponse,
} from './ogp.js';
import { prepareOgpAvatar } from './profile-card-image.js';

/**
 * ふりかえりの共有画像（SEASON-07）。Nagi の名物の絵文字のクラウドを左に大きく置き、
 * 右に全肯定流行語大賞（SEASON-25）の大賞と一言・ノミネートを添える。流行語大賞が無ければ
 * 絵文字のクラウドを横いっぱいに使う。シェアしていない結果は AppView が返さないので、
 * そのときは既定の画像へ落ちる。回数などの数値は載せない（SEASON-13）。
 */

const COLOR = {
	bg: '#e5fbfb',
	bg2: '#ffebfc',
	text: '#202632',
	muted: '#5c6675',
	accent: '#007b7e',
	band: '#68dfe1',
	line: '#c2cece',
};

type Wrapped = {
	year: number;
	status: string;
	actor: { did: string; handle: string; displayName?: string; avatar?: string };
	buzzwords?: Array<{ term: string; comment?: string }>;
	emojis?: Array<{ emoji: string; emojiUri?: string; weight?: number }>;
};

/**
 * カスタム絵文字の画像。satori は WebP を描けないので、本人の PDS の blob を Bluesky の CDN で
 * PNG に変えてもらう（透過を保つ）。DID と CID を検証してから組み立てる（SSRF 防止）。
 */
async function customEmojiImage(uri: string): Promise<string | undefined> {
	try {
		const { emoji } = await appViewJson<{
			emoji: { did?: string; mediaType?: string; formats?: Record<string, unknown> };
		}>(`/xrpc/com.suibari.nagi.getEmoji?uri=${encodeURIComponent(uri)}`);
		if (!emoji.did || !isSafeDid(emoji.did) || emoji.mediaType === 'application/lottie+zip')
			return undefined;
		const cid = [emoji.formats?.png_128, emoji.formats?.webp_128, emoji.formats?.gif_128].find(
			(value): value is string => typeof value === 'string' && /^[a-z0-9]{20,100}$/.test(value),
		);
		if (!cid) return undefined;
		return await prepareOgpAvatar(
			`https://cdn.bsky.app/img/feed_thumbnail/plain/${emoji.did}/${cid}@png`,
		);
	} catch {
		return undefined;
	}
}

/** 絵文字のクラウドを描く枠（px）。流行語大賞があるときは右に欄を空ける。 */
const CLOUD_BOX = { width: 620, height: 430 };
const CLOUD_BOX_WIDE = { width: 1060, height: 430 };

/** 日本語の言葉は「」、それ以外は “” で囲む（画面と同じ）。 */
const quote = (term: string) =>
	/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(term)
		? `「${term}」`
		: `“${term}”`;

export default async function handler(request: FunctionRequest, response: ImageFunctionResponse) {
	if (request.method !== 'GET' && request.method !== 'HEAD') return response.status(405).end();
	const did = first(request.query.did);
	const year = Number(first(request.query.year));
	const en = first(request.query.lang) === 'en';
	if (!isSafeDid(did) || !Number.isInteger(year) || year < 2026 || year > 2100)
		return fallback(response);

	try {
		const wrapped = await appViewJson<Wrapped>(
			`/xrpc/com.suibari.nagi.getWrapped?${new URLSearchParams({ actor: did, year: String(year) })}`,
			'no-store',
		);
		if (wrapped.status !== 'ready') return fallback(response);
		const avatar = await prepareOgpAvatar(absoluteAvatar(wrapped.actor.avatar));
		const name = flatten(wrapped.actor.displayName || wrapped.actor.handle, 20);
		const title = en ? `${name}'s ${year} on Nagi` : `${name}さんの${year}年のふりかえり`;
		const awards = (wrapped.buzzwords ?? []).slice(0, 3).map((a) => ({
			length: [...flatten(a.term, 12)].length,
			term: quote(flatten(a.term, 12)),
			// 選評（説明・使われ方・選んだ理由）は長めなので、右の欄に収まる長さで切る（英語は1文字が細い）。
			comment: flatten(a.comment, en ? 320 : 150),
		}));
		const grand = awards[0];
		const nominees = awards.slice(1);
		const box = grand ? CLOUD_BOX : CLOUD_BOX_WIDE;
		// 画面と同じ渦巻き状の配置。画像の枠に収まるよう全体を縮める。
		const emojiItems = (wrapped.emojis ?? []).slice(0, 15).map((item) => ({
			...item,
			weight: Math.min(5, Math.max(1, item.weight ?? 1)),
		}));
		const emojis = await Promise.all(
			emojiItems.map(async (item) => ({
				text: item.emojiUri ? undefined : item.emoji,
				image: item.emojiUri ? await customEmojiImage(item.emojiUri) : undefined,
			})),
		);
		const layout = layoutEmojis(emojiItems, box.width / box.height);
		const scale = Math.min(box.width / layout.width, box.height / layout.height, 1.4);
		const offsetX = (box.width - layout.width * scale) / 2;
		const offsetY = (box.height - layout.height * scale) / 2;
		const labels = en
			? {
					buzzwords: 'Feel-Good Word of the Year',
					grand: 'Grand prize',
					nominees: 'Nominees',
					emojis: 'Emoji',
				}
			: {
					buzzwords: '全肯定流行語大賞',
					grand: '大賞',
					nominees: 'ノミネート',
					emojis: 'よく使った絵文字',
				};
		// 言葉が長くても1行に収まる大きさ（欄の幅は約360px）。
		const grandSize = !grand
			? 0
			: grand.length <= 4
				? 60
				: grand.length <= 7
					? 44
					: grand.length <= 10
						? 30
						: 24;
		const fonts = await loadFonts(
			[title, ...awards.flatMap((a) => [a.term, a.comment]), ...Object.values(labels), 'Nagi'].join(
				'',
			),
		);

		const image = new ImageResponse(
			<div
				style={{
					width: '100%',
					height: '100%',
					display: 'flex',
					flexDirection: 'column',
					padding: '56px 70px',
					fontFamily: fonts ? 'Noto Sans JP' : 'sans-serif',
					color: COLOR.text,
					background: `linear-gradient(145deg, ${COLOR.bg} 0%, ${COLOR.bg2} 100%)`,
				}}
			>
				<div style={{ display: 'flex', alignItems: 'center' }}>
					<div
						style={{
							width: 96,
							height: 96,
							marginRight: 24,
							display: 'flex',
							alignItems: 'center',
							justifyContent: 'center',
							borderRadius: 48,
							overflow: 'hidden',
							background: COLOR.band,
							fontSize: 44,
							fontWeight: 700,
						}}
					>
						{avatar ? (
							<img src={avatar} width={96} height={96} style={{ objectFit: 'cover' }} />
						) : (
							initials(wrapped.actor)
						)}
					</div>
					<div style={{ display: 'flex', flexDirection: 'column' }}>
						<div style={{ display: 'flex', fontSize: 24, color: COLOR.accent, fontWeight: 700 }}>
							Nagi
						</div>
						<div
							style={{ display: 'flex', fontSize: title.length > 18 ? 44 : 52, fontWeight: 700 }}
						>
							{title}
						</div>
					</div>
				</div>
				<div style={{ display: 'flex', marginTop: 20, flex: 1 }}>
					<div
						style={{
							display: 'flex',
							flexDirection: 'column',
							width: box.width,
							marginRight: grand ? 40 : 0,
						}}
					>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.emojis}</div>
						<div
							style={{
								display: 'flex',
								position: 'relative',
								width: box.width,
								height: box.height,
								marginTop: 4,
							}}
						>
							{emojis.map((emoji, i) => {
								const spot = layout.placed[i];
								const size = (CLOUD_EMOJI_PX[emojiItems[i].weight] ?? CLOUD_EMOJI_PX[1]) * scale;
								const box = {
									position: 'absolute' as const,
									left: offsetX + spot.x * scale,
									top: offsetY + spot.y * scale,
									width: spot.width * scale,
									height: spot.height * scale,
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'center',
								};
								return emoji.image ? (
									<div key={i} style={box}>
										<img
											src={emoji.image}
											width={size}
											height={size}
											style={{ objectFit: 'contain' }}
										/>
									</div>
								) : (
									<div key={i} style={{ ...box, fontSize: size * 0.9, lineHeight: 1 }}>
										{emoji.text}
									</div>
								);
							})}
						</div>
					</div>
					{grand ? (
						<div style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
							<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>
								{labels.buzzwords}
							</div>
							<div
								style={{
									display: 'flex',
									flexDirection: 'column',
									marginTop: 12,
									padding: '18px 22px',
									borderRadius: 20,
									background: 'rgba(255, 255, 255, 0.72)',
								}}
							>
								<div style={{ display: 'flex' }}>
									<div
										style={{
											display: 'flex',
											padding: '2px 14px',
											borderRadius: 999,
											background: COLOR.accent,
											color: '#ffffff',
											fontSize: 20,
											fontWeight: 700,
										}}
									>
										{labels.grand}
									</div>
								</div>
								<div
									style={{
										display: 'flex',
										marginTop: 6,
										fontSize: grandSize,
										fontWeight: 700,
										lineHeight: 1.2,
										whiteSpace: 'nowrap',
										color: COLOR.accent,
									}}
								>
									{grand.term}
								</div>
								<div
									style={{
										display: 'flex',
										marginTop: 8,
										fontSize: [...grand.comment].length > (en ? 160 : 80) ? 16 : 19,
										lineHeight: 1.5,
										color: COLOR.text,
									}}
								>
									{grand.comment}
								</div>
							</div>
							{nominees.length ? (
								<div style={{ display: 'flex', flexDirection: 'column', marginTop: 14 }}>
									<div style={{ display: 'flex', fontSize: 18, color: COLOR.muted }}>
										{labels.nominees}
									</div>
									<div style={{ display: 'flex', flexWrap: 'wrap', marginTop: 2 }}>
										{nominees.map((nominee) => (
											<div
												key={nominee.term}
												style={{
													display: 'flex',
													marginRight: 16,
													fontSize: 28,
													fontWeight: 700,
													color: COLOR.text,
													whiteSpace: 'nowrap',
												}}
											>
												{nominee.term}
											</div>
										))}
									</div>
								</div>
							) : null}
						</div>
					) : null}
				</div>
			</div>,
			{
				width: CARD_WIDTH,
				height: CARD_HEIGHT,
				fonts,
				emoji: 'twemoji',
				headers: {
					// シェアを取り消したら早く消えるよう、共有キャッシュは短くする。
					'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
					'Content-Disposition': `inline; filename="nagi-wrapped-${year}.png"`,
				},
			},
		);
		image.headers.forEach((value, key) => response.setHeader(key, value));
		response.status(image.status);
		if (request.method === 'HEAD') return response.end();
		return response.end(new Uint8Array(await image.arrayBuffer()));
	} catch (error) {
		console.error('Failed to generate wrapped OGP:', error);
		return fallback(response);
	}
}
