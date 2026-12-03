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
 * 初凪のおみくじの共有画像（SEASON-12）。紙は縦長、画像は横長なので、紙を左に縦のまま置き、
 * タイトルを縦書きで見せる。右にタイトル・3項目・結んだ人を横書きで並べる。
 * 解説は長いので画像には載せない。
 */

/** tokens.css の --hatsunagi-* と同じ値。共有画像は閲覧者のテーマに左右されない。 */
const COLOR = {
	sky: '#f3efe6',
	skyDeep: '#e6dccb',
	paper: '#fbf7ee',
	paperEdge: '#e8dfcc',
	ink: '#2a2420',
	inkMuted: '#6b5f55',
	red: '#c0333b',
	rope: '#c8a266',
	ropeDark: '#8f6d3c',
};

type Omikuji = {
	year: number;
	title: string;
	items: Array<{ key: string; labelJa: string; labelEn: string }>;
	actor: { did: string; handle: string; displayName?: string; avatar?: string };
};

/** satori は writing-mode を持たないので、1文字ずつ縦に積む。長音は縦向きの線に置き換える。 */
const verticalChars = (text: string) =>
	[...text].map((char) => (char === 'ー' || char === '－' || char === '-' ? '｜' : char));

const PAPER_WIDTH = 230;
const PAPER_LEFT = 120;

export default async function handler(request: FunctionRequest, response: ImageFunctionResponse) {
	if (request.method !== 'GET' && request.method !== 'HEAD') return response.status(405).end();
	const did = first(request.query.did);
	const year = Number(first(request.query.year));
	const en = first(request.query.lang) === 'en';
	if (!isSafeDid(did) || !Number.isInteger(year) || year < 2027 || year > 2100)
		return fallback(response);

	try {
		// 控えを消したおみくじは AppView が返さない（NotFound）。そのときは既定の画像へ。
		const omikuji = await appViewJson<Omikuji | { muted: true }>(
			`/xrpc/com.suibari.nagi.getOmikuji?${new URLSearchParams({ actor: did, year: String(year) })}`,
			'no-store',
		);
		if ('muted' in omikuji) return fallback(response);
		const avatar = await prepareOgpAvatar(absoluteAvatar(omikuji.actor.avatar));
		const name = flatten(omikuji.actor.displayName || omikuji.actor.handle, 20);
		const handle = `@${flatten(omikuji.actor.handle, 40)}`;
		const title = flatten(omikuji.title, 24);
		const chars = verticalChars(title).slice(0, 14);
		const items = omikuji.items.map((item) => (en ? item.labelEn : item.labelJa));
		const label = en ? `Hatsunagi ${year} — Nagi` : `初凪 ${year} — Nagi`;
		const heading = en ? 'Especially lucky' : '特によかったこと';
		const fonts = await loadFonts(
			[title, ...chars, ...items, label, heading, '御神籤', name, handle, '—'].join(''),
		);
		const charSize = chars.length > 10 ? 34 : 40;

		const image = new ImageResponse(
			<div
				style={{
					width: '100%',
					height: '100%',
					display: 'flex',
					position: 'relative',
					fontFamily: fonts ? 'Noto Sans JP' : 'sans-serif',
					color: COLOR.ink,
					background: `linear-gradient(180deg, ${COLOR.sky} 0%, ${COLOR.skyDeep} 100%)`,
				}}
			>
				{/* 紐。紙はここに結ばれている。 */}
				<div
					style={{
						position: 'absolute',
						left: 0,
						right: 0,
						top: 44,
						height: 14,
						display: 'flex',
						background: `repeating-linear-gradient(110deg, ${COLOR.rope} 0px, ${COLOR.rope} 12px, ${COLOR.ropeDark} 12px, ${COLOR.ropeDark} 18px)`,
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: PAPER_LEFT,
						top: 30,
						width: PAPER_WIDTH,
						height: 560,
						display: 'flex',
						flexDirection: 'column',
						alignItems: 'center',
						background: COLOR.paper,
						border: `2px solid ${COLOR.paperEdge}`,
						borderRadius: 6,
						boxShadow: '0 10px 24px rgba(60,40,20,0.18)',
					}}
				>
					<div
						style={{
							width: '100%',
							display: 'flex',
							justifyContent: 'center',
							padding: '12px 0',
							background: COLOR.red,
							color: COLOR.paper,
							fontSize: 26,
							fontWeight: 700,
							letterSpacing: 12,
						}}
					>
						御神籤
					</div>
					<div
						style={{
							display: 'flex',
							flexDirection: 'column',
							alignItems: 'center',
							marginTop: 22,
							fontSize: charSize,
							fontWeight: 700,
							lineHeight: 1.12,
						}}
					>
						{chars.map((char, i) => (
							<div key={i} style={{ display: 'flex' }}>
								{char}
							</div>
						))}
					</div>
				</div>
				<div
					style={{
						position: 'absolute',
						left: PAPER_LEFT + PAPER_WIDTH + 80,
						right: 70,
						top: 110,
						bottom: 60,
						display: 'flex',
						flexDirection: 'column',
					}}
				>
					<div style={{ display: 'flex', fontSize: 24, fontWeight: 700, color: COLOR.red }}>
						{label}
					</div>
					<div
						style={{
							display: 'block',
							marginTop: 18,
							fontSize: title.length > 14 ? 50 : 60,
							fontWeight: 700,
							lineHeight: 1.25,
							lineClamp: 2,
							overflow: 'hidden',
							wordBreak: 'break-word',
						}}
					>
						{title}
					</div>
					<div style={{ display: 'flex', marginTop: 30, fontSize: 22, color: COLOR.inkMuted }}>
						{heading}
					</div>
					<div style={{ display: 'flex', marginTop: 12 }}>
						{items.map((item) => (
							<div
								key={item}
								style={{
									display: 'flex',
									marginRight: 14,
									padding: '6px 18px',
									border: `3px solid ${COLOR.red}`,
									borderRadius: 4,
									color: COLOR.red,
									fontSize: 30,
									fontWeight: 700,
								}}
							>
								{item}
							</div>
						))}
					</div>
					<div style={{ display: 'flex', alignItems: 'center', marginTop: 'auto', fontSize: 28 }}>
						<div
							style={{
								width: 56,
								height: 56,
								marginRight: 16,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								borderRadius: 28,
								overflow: 'hidden',
								background: COLOR.paperEdge,
								fontSize: 26,
								fontWeight: 700,
							}}
						>
							{avatar ? (
								<img src={avatar} width={56} height={56} style={{ objectFit: 'cover' }} />
							) : (
								initials(omikuji.actor)
							)}
						</div>
						<div style={{ display: 'flex', fontWeight: 700, marginRight: 12 }}>{name}</div>
						<div
							style={{
								display: 'flex',
								fontSize: 20,
								color: COLOR.inkMuted,
								overflow: 'hidden',
								whiteSpace: 'nowrap',
							}}
						>
							{handle}
						</div>
					</div>
				</div>
			</div>,
			{
				width: CARD_WIDTH,
				height: CARD_HEIGHT,
				fonts,
				headers: {
					// 控えを消したら共有画像からも早く消えるよう、共有キャッシュは短くする。
					'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
					'Content-Disposition': `inline; filename="nagi-hatsunagi-${year}.png"`,
				},
			},
		);
		image.headers.forEach((value, key) => response.setHeader(key, value));
		response.status(image.status);
		if (request.method === 'HEAD') return response.end();
		return response.end(new Uint8Array(await image.arrayBuffer()));
	} catch (error) {
		console.error('Failed to generate omikuji OGP:', error);
		return fallback(response);
	}
}
