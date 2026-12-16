#!/usr/bin/env node
/**
 * お知らせのリアクション対象のレコードを運営者の PDS に置き、その参照を announcements.json に書く。
 * 手順は docs/announcements.md。
 *
 *   node scripts/announcement-record.mjs <id>          作るレコードを表示する（書き込まない）
 *   NAGI_OPERATOR_HANDLE=... NAGI_OPERATOR_APP_PASSWORD=... \
 *     node scripts/announcement-record.mjs <id> --write
 */
import { readFile, writeFile } from 'node:fs/promises';
import { Agent, AtpAgent } from '@atproto/api';

const COLLECTION = 'com.suibari.nagi.announcement';
const FILE = new URL('../src/lib/announcements/announcements.json', import.meta.url);

const [id, flag, ...rest] = process.argv.slice(2);
if (!id || rest.length || (flag !== undefined && flag !== '--write')) {
	console.error('usage: node scripts/announcement-record.mjs <id> [--write]');
	process.exit(1);
}

const data = JSON.parse(await readFile(FILE, 'utf8'));
const item = data.announcements.find((entry) => entry.id === id);
if (!item) throw new Error(`${id} は announcements.json にありません`);
if (item.subject) {
	console.log('作成済みです', item.subject);
	process.exit(0);
}
// 本文は入れない。あとから文面を直しても CID が変わらず、付いたリアクションが残る。
const record = { $type: COLLECTION, id, createdAt: new Date(item.publishedAt).toISOString() };
console.log(record);
if (flag !== '--write') {
	console.log('書き込んでいません。PDS へ置くには --write を付けます。');
	process.exit(0);
}

const handle = process.env.NAGI_OPERATOR_HANDLE;
const password = process.env.NAGI_OPERATOR_APP_PASSWORD;
if (!handle || !password)
	throw new Error('NAGI_OPERATOR_HANDLE と NAGI_OPERATOR_APP_PASSWORD を設定してください');

async function findPds(identifier) {
	const did = identifier.startsWith('did:')
		? identifier
		: (
				await new Agent('https://public.api.bsky.app').com.atproto.identity.resolveHandle({
					handle: identifier,
				})
			).data.did;
	const url = did.startsWith('did:web:')
		? `https://${did.slice('did:web:'.length)}/.well-known/did.json`
		: `https://plc.directory/${did}`;
	const response = await fetch(url);
	if (!response.ok) throw new Error(`DID document を読めません（${response.status}）`);
	const endpoint = (await response.json()).service?.find((s) =>
		s.id.endsWith('#atproto_pds'),
	)?.serviceEndpoint;
	if (!endpoint) throw new Error('PDS が見つかりません');
	return endpoint;
}

const agent = new AtpAgent({ service: await findPds(handle) });
await agent.login({ identifier: handle, password });
const target = { repo: agent.assertDid, collection: COLLECTION, rkey: id };
// 前回 PDS へ置いた後にファイルへ書けなかったときは、あるものを使う。
const existing = await agent.com.atproto.repo.getRecord(target).catch((error) => {
	if (error?.error === 'RecordNotFound') return undefined;
	throw error;
});
const { uri, cid } = (
	existing ??
	(await agent.com.atproto.repo.putRecord({ ...target, record, validate: false, swapRecord: null }))
).data;
item.subject = { uri, cid };
await writeFile(FILE, `${JSON.stringify(data, null, '\t')}\n`);
console.log('announcements.json に書きました', item.subject);
