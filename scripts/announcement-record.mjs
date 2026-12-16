#!/usr/bin/env node
// @ts-nocheck -- このリポジトリには Node の型が無い。
/**
 * お知らせのリアクション対象のレコード（UI-21）。手順は docs/announcements.md。
 *
 *   node scripts/announcement-record.mjs          参照（subject）を計算して announcements.json に書く。通信しない
 *   node scripts/announcement-record.mjs --write  まだ無いレコードを運営者の PDS に置く。main へのマージで Actions が走らせる
 *
 * パスワードを渡して動かすので、依存パッケージを使わない。
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const OPERATOR = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
const COLLECTION = 'com.suibari.nagi.announcement';
const FILE = new URL('../src/lib/announcements/announcements.json', import.meta.url);

/** 本文は入れない。あとから文面を直しても CID が変わらず、付いたリアクションが残る。 */
export const recordOf = ({ id, publishedAt }) => ({
	$type: COLLECTION,
	id,
	createdAt: new Date(publishedAt).toISOString(),
});

/** 値が短い文字列だけのレコードの CID（DAG-CBOR・SHA-256）。ほかの形には使えない。 */
export function cidOf(record) {
	const text = (value) => {
		const bytes = Buffer.from(value);
		if (bytes.length > 255) throw new Error('長い文字列には対応していません');
		const head = bytes.length < 24 ? [0x60 + bytes.length] : [0x78, bytes.length];
		return Buffer.concat([Buffer.from(head), bytes]);
	};
	const keys = Object.keys(record).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
	const block = Buffer.concat([
		Buffer.from([0xa0 + keys.length]),
		...keys.flatMap((key) => [text(key), text(record[key])]),
	]);
	const cid = [0x01, 0x71, 0x12, 0x20, ...createHash('sha256').update(block).digest()];
	const bits = cid.map((byte) => byte.toString(2).padStart(8, '0')).join('');
	return `b${bits.replace(/.{1,5}/g, (five) => 'abcdefghijklmnopqrstuvwxyz234567'[parseInt(five.padEnd(5, '0'), 2)])}`;
}

export const subjectOf = (item) => ({
	uri: `at://${OPERATOR}/${COLLECTION}/${item.id}`,
	cid: cidOf(recordOf(item)),
});

async function call(pds, method, { query, body, token } = {}) {
	const response = await fetch(
		`${pds}/xrpc/${method}${query ? `?${new URLSearchParams(query)}` : ''}`,
		{
			method: body ? 'POST' : 'GET',
			headers: {
				...(body && { 'content-type': 'application/json' }),
				...(token && { authorization: `Bearer ${token}` }),
			},
			body: body && JSON.stringify(body),
			signal: AbortSignal.timeout(30_000),
		},
	);
	const data = await response.json().catch(() => ({}));
	if (response.ok) return data;
	if (data.error === 'RecordNotFound') return undefined;
	throw new Error(`${method}: ${response.status} ${data.error ?? ''}`);
}

/**
 * 何度走らせてもよい。あるレコードには触れない。
 * @param {Record<string, any>[]} items
 * @param {string | undefined} password
 */
export async function placeRecords(items, password) {
	const targets = items.filter((item) => !item.withdrawn);
	if (!targets.length) return console.log('対象のお知らせはありません');
	const response = await fetch(`https://plc.directory/${OPERATOR}`);
	if (!response.ok) throw new Error(`DID document を読めません（${response.status}）`);
	const pds = (await response.json()).service?.find(({ id }) =>
		id.endsWith('#atproto_pds'),
	)?.serviceEndpoint;
	if (!pds) throw new Error('PDS が見つかりません');

	let token;
	for (const item of targets) {
		const { uri, cid } = subjectOf(item);
		if (item.subject?.uri !== uri || item.subject.cid !== cid)
			throw new Error(`${item.id}: subject がレコードの中身と違います`);
		const target = { repo: OPERATOR, collection: COLLECTION, rkey: item.id };
		let placed = await call(pds, 'com.atproto.repo.getRecord', { query: target });
		const exists = Boolean(placed);
		if (!placed) {
			if (!password) throw new Error('NAGI_OPERATOR_APP_PASSWORD がありません');
			token ??= (
				await call(pds, 'com.atproto.server.createSession', {
					body: { identifier: OPERATOR, password },
				})
			).accessJwt;
			placed = await call(pds, 'com.atproto.repo.putRecord', {
				token,
				body: { ...target, record: recordOf(item), validate: false, swapRecord: null },
			});
		}
		if (placed?.cid !== cid)
			throw new Error(`${item.id}: PDS のレコードの CID が subject と違います`);
		console.log(`${item.id}: ${exists ? '置いてあります' : '置きました'}`);
	}
}

async function main() {
	const [flag, ...rest] = process.argv.slice(2);
	if (rest.length || (flag !== undefined && flag !== '--write'))
		throw new Error('usage: node scripts/announcement-record.mjs [--write]');
	const data = JSON.parse(readFileSync(FILE, 'utf8'));
	if (flag) return placeRecords(data.announcements, process.env.NAGI_OPERATOR_APP_PASSWORD);
	for (const item of data.announcements) item.subject = subjectOf(item);
	writeFileSync(FILE, `${JSON.stringify(data, null, '\t')}\n`);
	console.log('announcements.json に参照を書きました。PDS には置いていません。');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
