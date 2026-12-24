// AppView 側の OG 生成エンドポイントの代役（スパイク専用）。
// 既存の api/*.tsx を変更せずに Node の http サーバーから呼ぶ。本実装では AppView（Express）の
// ルートに載せ、描画は worker_threads に逃がす（設計はメモの §1）。
import { createServer } from 'node:http';
import adventCard from '../../api/advent-card.js';
import omikujiCard from '../../api/omikuji-card.js';
import postCard from '../../api/post-card.js';
import profileCard from '../../api/profile-card.js';
import wrappedCard from '../../api/wrapped-card.js';
import { runVercelHandler } from './adapter.js';
import { installMemoFetch } from './memo-fetch.js';

const handlers: Record<string, any> = {
	'profile-card': profileCard,
	'post-card': postCard,
	'advent-card': adventCard,
	'wrapped-card': wrappedCard,
	'omikuji-card': omikujiCard,
};
installMemoFetch();
const port = Number(process.env.PORT ?? 8790);
createServer(async (req, res) => {
	const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
	const name = /^\/api\/og\/([a-z-]+)$/.exec(url.pathname)?.[1];
	const handler = name && handlers[name];
	if (!handler) {
		res.writeHead(404).end();
		return;
	}
	const response = await runVercelHandler(handler, new Request(url, { method: req.method }));
	res.writeHead(response.status, Object.fromEntries(response.headers));
	res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, '127.0.0.1', () => console.log(`og server on :${port}`));
