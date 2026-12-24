import { ImageResponse } from '@vercel/og';
import React from 'react';
import { CARD_HEIGHT, CARD_WIDTH } from '../../src/lib/card/design.js';
import { isSafeDid } from '../../src/lib/og/html.js';
import { omikujiNumber, toKanjiNumber } from '../../src/lib/og/omikuji.js';
import {
	absoluteAvatar,
	appViewJson,
	fallback,
	first,
	flatten,
	initials,
	loadFonts,
	loadMinchoFont,
	type FunctionRequest,
	type ImageFunctionResponse,
} from './ogp.js';
import { prepareOgpAvatar } from './profile-card-image.js';

/**
 * 初凪のおみくじの共有画像（SEASON-12）。左に画面と同じ明朝体の紙（番号・縦書きの題・
 * 二重の朱枠・朱印）を縦長のまま置き、右に3項目の欄とその一言、結んだ人を並べる。
 * 締めの一言は長いので画像には載せない。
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
	items: Array<{
		key: string;
		labelJa: string;
		labelEn: string;
		commentJa?: string;
		commentEn?: string;
	}>;
	actor: { did: string; handle: string; displayName?: string; avatar?: string };
};

/** satori は writing-mode を持たないので、1文字ずつ縦に積む。長音は縦向きの線に置き換える。 */
const verticalChars = (text: string) =>
	[...text].map((char) => (char === 'ー' || char === '－' || char === '-' ? '｜' : char));

const PAPER = { left: 70, top: 30, width: 300, height: 570 };

export default async function handler(request: FunctionRequest, response: ImageFunctionResponse) {
	if (request.method !== 'GET' && request.method !== 'HEAD') return response.status(405).end();
	const did = first(request.query.did);
	const year = Number(first(request.query.year));
	const en = first(request.query.lang) === 'en';
	if (!isSafeDid(did) || !Number.isInteger(year) || year < 2027 || year > 2100)
		return fallback(response);

	try {
		// 控えを消したおみくじは AppView が返さない（NotFound）。そのときは既定の画像へ。
		// 結んだ人のアカウントが使えないとき（SEASON-17）も内容を出さない。
		const omikuji = await appViewJson<Omikuji | { muted: true } | { unavailable: true }>(
			`/xrpc/com.suibari.nagi.getOmikuji?${new URLSearchParams({ actor: did, year: String(year) })}`,
			'no-store',
		);
		if ('muted' in omikuji || 'unavailable' in omikuji) return fallback(response);
		const avatar = await prepareOgpAvatar(absoluteAvatar(omikuji.actor.avatar));
		const name = flatten(omikuji.actor.displayName || omikuji.actor.handle, 20);
		const handle = `@${flatten(omikuji.actor.handle, 40)}`;
		const title = flatten(omikuji.title, 24);
		const chars = verticalChars(title).slice(0, 14);
		const number = omikujiNumber(omikuji.title);
		const numberLabel = en ? `No. ${number}` : `第${toKanjiNumber(number)}番`;
		const items = omikuji.items.map((item) => ({
			label: en ? item.labelEn : item.labelJa,
			line: flatten(en ? (item.commentEn ?? '') : (item.commentJa ?? ''), en ? 90 : 46),
		}));
		const label = en ? `Hatsunagi ${year}` : `初凪 ${year}`;
		const sansText = [label, 'Nagi', name, handle, ...items.map((i) => i.line)].join('');
		const minchoText = [
			'御神籤',
			'凪',
			numberLabel,
			title,
			...chars,
			...items.map((i) => i.label),
		].join('');
		const [sans, mincho] = await Promise.all([loadFonts(sansText), loadMinchoFont(minchoText)]);
		const fonts = [...(sans ?? []), ...(mincho ? [mincho] : [])];
		const serif = mincho ? 'Shippori Mincho' : sans ? 'Noto Sans JP' : 'serif';
		const charSize = chars.length > 11 ? 34 : chars.length > 8 ? 40 : 46;

		const image = new ImageResponse(
			<div
				style={{
					width: '100%',
					height: '100%',
					display: 'flex',
					position: 'relative',
					fontFamily: sans ? 'Noto Sans JP' : 'sans-serif',
					color: COLOR.ink,
					background: `linear-gradient(180deg, ${COLOR.sky} 0%, ${COLOR.skyDeep} 100%)`,
				}}
			>
				{/* 注連縄のような紐。紙はここに結ばれている。 */}
				<div
					style={{
						position: 'absolute',
						left: 0,
						right: 0,
						top: 40,
						height: 18,
						display: 'flex',
						borderRadius: 9,
						background: `repeating-linear-gradient(120deg, ${COLOR.rope} 0px, ${COLOR.rope} 14px, ${COLOR.ropeDark} 14px, ${COLOR.ropeDark} 18px)`,
					}}
				/>
				{/* 紙。外の白い余白、二重の朱枠、番号と「御神籤」、縦書きの題、朱印。 */}
				<div
					style={{
						position: 'absolute',
						left: PAPER.left,
						top: PAPER.top,
						width: PAPER.width,
						height: PAPER.height,
						display: 'flex',
						padding: 14,
						background: COLOR.paper,
						borderRadius: 3,
						boxShadow: '0 14px 30px rgba(60,40,20,0.2)',
					}}
				>
					<div
						style={{
							display: 'flex',
							flex: 1,
							padding: 3,
							border: `3px solid ${COLOR.red}`,
						}}
					>
						<div
							style={{
								display: 'flex',
								flexDirection: 'column',
								flex: 1,
								padding: '16px 18px',
								border: `1px solid ${COLOR.red}`,
								position: 'relative',
								fontFamily: serif,
							}}
						>
							<div
								style={{
									display: 'flex',
									justifyContent: 'space-between',
									alignItems: 'baseline',
									paddingBottom: 10,
									borderBottom: `2px solid ${COLOR.red}`,
									color: COLOR.red,
									fontWeight: 600,
								}}
							>
								<div style={{ display: 'flex', fontSize: 20 }}>{numberLabel}</div>
								<div style={{ display: 'flex', fontSize: 28, letterSpacing: 10 }}>御神籤</div>
							</div>
							<div
								style={{
									display: 'flex',
									flexDirection: 'column',
									alignItems: 'center',
									marginTop: 22,
									fontSize: charSize,
									fontWeight: 600,
									lineHeight: 1.12,
								}}
							>
								{chars.map((char, i) => (
									<div key={i} style={{ display: 'flex' }}>
										{char}
									</div>
								))}
							</div>
							<div
								style={{
									position: 'absolute',
									right: 14,
									bottom: 14,
									width: 58,
									height: 58,
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'center',
									border: `3px solid ${COLOR.red}`,
									borderRadius: 6,
									color: COLOR.red,
									fontSize: 34,
									fontWeight: 600,
									transform: 'rotate(-6deg)',
									opacity: 0.85,
								}}
							>
								凪
							</div>
						</div>
					</div>
				</div>
				<div
					style={{
						position: 'absolute',
						left: PAPER.left + PAPER.width + 56,
						right: 64,
						top: 96,
						bottom: 52,
						display: 'flex',
						flexDirection: 'column',
					}}
				>
					<div style={{ display: 'flex', fontSize: 22, fontWeight: 700, color: COLOR.red }}>
						{label}
					</div>
					{/* 3項目の欄。画面の紙と同じく、見出しの朱の欄と一言。 */}
					<div
						style={{
							display: 'flex',
							flexDirection: 'column',
							marginTop: 18,
							border: `2px solid ${COLOR.red}`,
							background: COLOR.paper,
						}}
					>
						{items.map((item, i) => (
							<div
								key={item.label}
								style={{
									display: 'flex',
									alignItems: 'center',
									borderTop: i ? `2px solid ${COLOR.red}` : 'none',
								}}
							>
								<div
									style={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'center',
										alignSelf: 'stretch',
										width: en ? 150 : 96,
										padding: '0 8px',
										borderRight: `2px solid ${COLOR.red}`,
										color: COLOR.red,
										fontFamily: serif,
										fontSize: en ? 22 : 30,
										fontWeight: 600,
										letterSpacing: en ? 0 : 6,
									}}
								>
									{item.label}
								</div>
								<div
									style={{
										display: 'block',
										flex: 1,
										padding: '14px 18px',
										fontSize: 22,
										lineHeight: 1.5,
										lineClamp: 2,
										overflow: 'hidden',
									}}
								>
									{item.line}
								</div>
							</div>
						))}
					</div>
					<div style={{ display: 'flex', alignItems: 'center', marginTop: 'auto', fontSize: 26 }}>
						<div
							style={{
								width: 52,
								height: 52,
								marginRight: 14,
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'center',
								borderRadius: 26,
								overflow: 'hidden',
								background: COLOR.paperEdge,
								fontSize: 24,
								fontWeight: 700,
							}}
						>
							{avatar ? (
								<img src={avatar} width={52} height={52} style={{ objectFit: 'cover' }} />
							) : (
								initials(omikuji.actor)
							)}
						</div>
						<div style={{ display: 'flex', fontWeight: 700, marginRight: 12 }}>{name}</div>
						<div
							style={{
								display: 'flex',
								fontSize: 18,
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
