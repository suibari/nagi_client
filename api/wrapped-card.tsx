import { ImageResponse } from '@vercel/og';
import React from 'react';
import { CARD_HEIGHT, CARD_WIDTH } from '../src/lib/card/design.js';
import { isSafeDid } from '../src/lib/og/html.js';
import { CLOUD_WORD_PX, layoutWords } from '../src/lib/og/cloud.js';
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
} from './_ogp.js';
import { prepareOgpAvatar } from './_profile-card-image.js';

/**
 * ふりかえりの共有画像（SEASON-07）。シェアしていない結果は AppView が返さないので、
 * そのときは既定の画像へ落ちる。回数などの数値は載せない（SEASON-05）。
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
	words?: Array<{ term: string; weight?: number }>;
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

/** ワードクラウドを描く枠（px）。 */
const CLOUD_BOX = { width: 760, height: 400 };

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
		// 画面と同じ渦巻き状の配置。画像の枠に収まるよう全体を縮める。
		const words = (wrapped.words ?? []).slice(0, 30).map((w) => ({
			term: flatten(w.term, 12),
			weight: Math.min(5, Math.max(1, w.weight ?? 1)),
		}));
		const layout = layoutWords(words, CLOUD_BOX.width / CLOUD_BOX.height);
		const scale = Math.min(CLOUD_BOX.width / layout.width, CLOUD_BOX.height / layout.height, 1.6);
		const offsetX = (CLOUD_BOX.width - layout.width * scale) / 2;
		const offsetY = (CLOUD_BOX.height - layout.height * scale) / 2;
		const emojis = await Promise.all(
			(wrapped.emojis ?? []).slice(0, 6).map(async (item) => ({
				text: item.emojiUri ? undefined : item.emoji,
				image: item.emojiUri ? await customEmojiImage(item.emojiUri) : undefined,
			})),
		);
		const shownEmojis = emojis.filter((e) => e.text || e.image);
		const labels = en
			? { words: 'Words', emojis: 'Emoji' }
			: { words: 'よく使った言葉', emojis: 'よく使った絵文字' };
		const fonts = await loadFonts(
			[title, ...words.map((w) => w.term), labels.words, labels.emojis, 'Nagi'].join(''),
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
				<div style={{ display: 'flex', marginTop: 28, flex: 1 }}>
					<div style={{ display: 'flex', flexDirection: 'column', width: 760, marginRight: 40 }}>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.words}</div>
						<div
							style={{
								display: 'flex',
								position: 'relative',
								width: CLOUD_BOX.width,
								height: CLOUD_BOX.height,
								marginTop: 8,
							}}
						>
							{words.map((word, i) => {
								const spot = layout.placed[i];
								return (
									<div
										key={word.term}
										style={{
											position: 'absolute',
											left: offsetX + spot.x * scale,
											top: offsetY + spot.y * scale,
											width: spot.width * scale,
											height: spot.height * scale,
											display: 'flex',
											alignItems: 'center',
											justifyContent: 'center',
											fontSize: CLOUD_WORD_PX[word.weight] * scale,
											fontWeight: word.weight >= 4 ? 700 : 400,
											lineHeight: 1,
											whiteSpace: 'nowrap',
											color:
												word.weight === 5
													? COLOR.accent
													: word.weight >= 3
														? COLOR.text
														: COLOR.muted,
										}}
									>
										{word.term}
									</div>
								);
							})}
						</div>
					</div>
					<div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.emojis}</div>
						<div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
							{shownEmojis.map((emoji, i) =>
								emoji.image ? (
									<img
										key={i}
										src={emoji.image}
										width={64}
										height={64}
										style={{ margin: '0 14px 14px 0', objectFit: 'contain' }}
									/>
								) : (
									<div key={i} style={{ display: 'flex', fontSize: 56, margin: '0 14px 14px 0' }}>
										{emoji.text}
									</div>
								),
							)}
						</div>
					</div>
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
