import { ImageResponse } from '@vercel/og';
import React from 'react';
import { CARD_HEIGHT, CARD_WIDTH } from '../src/lib/card/design.js';
import { isSafeDid } from '../src/lib/og/html.js';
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
	weeks?: Array<{ start: string; median?: number }>;
	words?: Array<{ term: string }>;
	emojis?: Array<{ emoji: string; emojiUri?: string }>;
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

/** 週ごとの気分の中央値を折れ線にする。目盛りは付けない。 */
function moodPath(weeks: Wrapped['weeks'], width: number, height: number): string {
	const list = weeks ?? [];
	if (!list.length) return '';
	const step = width / Math.max(list.length - 1, 1);
	let path = '';
	let pen = false;
	list.forEach((week, i) => {
		if (week.median === undefined) {
			pen = false;
			return;
		}
		const x = i * step;
		const y = height / 2 - (week.median / 5) * (height / 2 - 6);
		path += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `;
		pen = true;
	});
	return path.trim();
}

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
		const words = (wrapped.words ?? []).slice(0, 3).map((w) => flatten(w.term, 12));
		const emojis = await Promise.all(
			(wrapped.emojis ?? []).slice(0, 5).map(async (item) => ({
				text: item.emojiUri ? undefined : item.emoji,
				image: item.emojiUri ? await customEmojiImage(item.emojiUri) : undefined,
			})),
		);
		const shownEmojis = emojis.filter((e) => e.text || e.image);
		const labels = en
			? { words: 'Words', emojis: 'Emoji', mood: 'Mood through the year' }
			: { words: 'よく使った言葉', emojis: 'よく使った絵文字', mood: '1年の気分' };
		const fonts = await loadFonts(
			[title, ...words, labels.words, labels.emojis, labels.mood, 'Nagi'].join(''),
		);
		const chartWidth = 520;
		const chartHeight = 300;
		const path = moodPath(wrapped.weeks, chartWidth, chartHeight);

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
				<div style={{ display: 'flex', marginTop: 40, flex: 1 }}>
					<div style={{ display: 'flex', flexDirection: 'column', width: 520, marginRight: 50 }}>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.mood}</div>
						<svg
							width={chartWidth}
							height={chartHeight}
							viewBox={`0 0 ${chartWidth} ${chartHeight}`}
							style={{ marginTop: 14 }}
						>
							<line
								x1="0"
								x2={chartWidth}
								y1={chartHeight / 2}
								y2={chartHeight / 2}
								stroke={COLOR.line}
								strokeWidth="2"
								strokeDasharray="6 6"
							/>
							{path ? (
								<path
									d={path}
									fill="none"
									stroke={COLOR.accent}
									strokeWidth="5"
									strokeLinejoin="round"
									strokeLinecap="round"
								/>
							) : null}
						</svg>
					</div>
					<div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted }}>{labels.words}</div>
						<div style={{ display: 'flex', flexDirection: 'column', marginTop: 8 }}>
							{words.map((word, i) => (
								<div
									key={word}
									style={{
										display: 'flex',
										fontSize: i === 0 ? 44 : 32,
										fontWeight: 700,
										lineHeight: 1.3,
									}}
								>
									{word}
								</div>
							))}
						</div>
						<div style={{ display: 'flex', fontSize: 22, color: COLOR.muted, marginTop: 22 }}>
							{labels.emojis}
						</div>
						<div style={{ display: 'flex', alignItems: 'center', marginTop: 10 }}>
							{shownEmojis.map((emoji, i) =>
								emoji.image ? (
									<img
										key={i}
										src={emoji.image}
										width={56}
										height={56}
										style={{ marginRight: 14, objectFit: 'contain' }}
									/>
								) : (
									<div key={i} style={{ display: 'flex', fontSize: 52, marginRight: 14 }}>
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
