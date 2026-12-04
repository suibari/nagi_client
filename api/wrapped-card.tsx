import { ImageResponse } from '@vercel/og';
import React from 'react';
import { CARD_HEIGHT, CARD_WIDTH } from '../src/lib/card/design.js';
import { isSafeDid } from '../src/lib/og/html.js';
import { CLOUD_EMOJI_PX, layoutEmojis } from '../src/lib/og/cloud.js';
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
 * ふりかえりの共有画像（SEASON-07）。Nagi の名物の絵文字のクラウドを左に大きく置き、
 * よく使った言葉を右に縦に並べる。シェアしていない結果は AppView が返さないので、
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
const CLOUD_BOX = { width: 720, height: 430 };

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
		const words = (wrapped.words ?? []).slice(0, 8).map((w) => flatten(w.term, 10));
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
		const layout = layoutEmojis(emojiItems, CLOUD_BOX.width / CLOUD_BOX.height);
		const scale = Math.min(CLOUD_BOX.width / layout.width, CLOUD_BOX.height / layout.height, 1.4);
		const offsetX = (CLOUD_BOX.width - layout.width * scale) / 2;
		const offsetY = (CLOUD_BOX.height - layout.height * scale) / 2;
		const labels = en
			? { words: 'Words', emojis: 'Emoji' }
			: { words: 'よく使った言葉', emojis: 'よく使った絵文字' };
		const fonts = await loadFonts([title, ...words, labels.words, labels.emojis, 'Nagi'].join(''));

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
							width: CLOUD_BOX.width,
							marginRight: 48,
						}}
					>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.emojis}</div>
						<div
							style={{
								display: 'flex',
								position: 'relative',
								width: CLOUD_BOX.width,
								height: CLOUD_BOX.height,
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
					<div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.words}</div>
						<div style={{ display: 'flex', flexDirection: 'column', marginTop: 10 }}>
							{words.map((word, i) => (
								<div
									key={word}
									style={{
										display: 'flex',
										fontSize: i === 0 ? 46 : i < 3 ? 36 : 28,
										fontWeight: i < 3 ? 700 : 400,
										lineHeight: 1.35,
										color: i === 0 ? COLOR.accent : i < 3 ? COLOR.text : COLOR.muted,
										whiteSpace: 'nowrap',
									}}
								>
									{word}
								</div>
							))}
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
