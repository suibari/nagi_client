// 本番（または指定の URL）の共有画像の関数が、実際に画像を作れているかを確かめる（#445）。
// .github/workflows/share-image-health.yml が毎日実行する。デプロイのあとにも手で実行する:
//   node scripts/check-share-images.mjs [サイトの URL] [点検に使うハンドル]
//   例）node scripts/check-share-images.mjs https://nagi.suibari.com suibari.com
//
// - 5つの関数（profile / post / advent / wrapped / omikuji）を日本語と英語（lang=en）で点検する
// - 引数なしの要求は既定の画像（/nagi_ogp.jpg）への 307 になるはず。500 なら関数が読み込みで落ちている
// - 中身のある要求は、PNG 1200×630 を 200 で返すはず。307 で既定の画像へ逃げていたら失敗（黙った代替を見逃さない）
// - リダイレクトはたどらない。CDN のキャッシュを避けるため、関数が使わない `check` を付ける
// - 点検に使う値（DID・ポスト・アドカレの日・ふりかえり・おみくじ）は AppView から求める。
//   その時期にデータが無い種類（期間外のおみくじ・未生成のふりかえりなど）は、読み込みの点検だけにする
// 失敗が1つでもあれば終了コード 1。

const site = (
	process.argv[2] ??
	process.env.SHARE_CHECK_SITE ??
	'https://nagi.suibari.com'
).replace(/\/$/, '');
const handle = process.argv[3] ?? process.env.SHARE_CHECK_ACTOR ?? 'suibari.com';
const APPVIEW = 'https://nagi-api.suibari.com';
const UA =
	'Mozilla/5.0 (compatible; nagi-share-image-check/1.0; +https://github.com/suibari/nagi_client)';
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const stamp = Date.now().toString(36);

let failed = false;
const fail = (msg) => {
	failed = true;
	console.error(`  ✗ ${msg}`);
};

async function appView(method, params) {
	const res = await fetch(`${APPVIEW}/xrpc/${method}?${new URLSearchParams(params)}`, {
		headers: { accept: 'application/json', 'user-agent': UA },
		signal: AbortSignal.timeout(20_000),
	});
	return res.ok ? res.json() : undefined;
}

/** リダイレクトをたどらずに取得する（307 で既定の画像に逃げていないかを見るため）。 */
async function get(path, params) {
	const url = `${site}${path}?${new URLSearchParams({ ...params, check: stamp })}`;
	try {
		const res = await fetch(url, {
			redirect: 'manual',
			headers: { accept: 'image/*', 'user-agent': UA },
			signal: AbortSignal.timeout(30_000),
		});
		return { url, res, body: new Uint8Array(await res.arrayBuffer()) };
	} catch (error) {
		return { url, error };
	}
}

const describe = ({ res, body, error }) =>
	error
		? `取得できません（${error.message}）`
		: `HTTP ${res.status}${res.headers.get('location') ? ` → ${res.headers.get('location')}` : ''}` +
			(res.status >= 500
				? `：${new TextDecoder().decode(body.subarray(0, 200)).replace(/\s+/g, ' ').trim()}`
				: '');

async function expectLoads(name, lang) {
	const got = await get(`/api/${name}`, lang === 'en' ? { lang } : {});
	const location = got.res?.headers.get('location') ?? '';
	if (got.res?.status === 307 && /\/nagi_ogp\.jpg$/.test(location)) {
		console.log(`  ✓ ${name} (${lang}) 読み込み：既定の画像への 307`);
	} else {
		fail(
			`${name} (${lang}) 読み込み：${describe(got)}（既定の画像への 307 のはず）\n      ${got.url}`,
		);
	}
}

async function expectImage(name, params, lang) {
	const got = await get(`/api/${name}`, lang === 'en' ? { ...params, lang } : params);
	const { res, body } = got;
	if (res?.status !== 200) {
		const hint = res?.status === 307 ? '。生成に失敗して既定の画像に逃げています' : '';
		fail(`${name} (${lang}) 画像：${describe(got)}（200 の PNG のはず${hint}）\n      ${got.url}`);
		return;
	}
	const isPng = PNG.every((byte, i) => body[i] === byte);
	const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
	const size = isPng && body.length >= 24 ? [view.getUint32(16), view.getUint32(20)] : [];
	if (!String(res.headers.get('content-type')).startsWith('image/png') || !isPng) {
		fail(
			`${name} (${lang}) 画像：PNG ではありません（${res.headers.get('content-type')}）\n      ${got.url}`,
		);
	} else if (size[0] !== 1200 || size[1] !== 630) {
		fail(`${name} (${lang}) 画像：大きさが ${size.join('×')}（1200×630 のはず）\n      ${got.url}`);
	} else {
		console.log(`  ✓ ${name} (${lang}) 画像：PNG 1200×630、${body.length} bytes`);
	}
}

// --- 点検に使う値を AppView から求める ---------------------------------------------

const year = Number(
	new Intl.DateTimeFormat('en', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(new Date()),
);
const profile = await appView('com.suibari.nagi.getProfile', { actor: handle, limit: '30' });
const did = profile?.profile?.did;
if (!did) {
	console.error(`✗ ${handle} のプロフィールを AppView から読めないため、点検できません`);
	process.exit(1);
}
const post = profile.feed?.items?.find(
	(item) =>
		typeof item.uri === 'string' &&
		item.uri.startsWith(`at://${did}/com.suibari.nagi.post/`) &&
		!item.kossori &&
		!item.threadKossori &&
		!item.article,
);

async function findAdvent() {
	for (const y of [year, year - 1]) {
		const calendar = await appView('com.suibari.nagi.getAdventCalendar', { year: String(y) });
		const card = calendar?.cards?.[0];
		if (card?.day) return { day: String(card.day), year: String(y) };
	}
}

async function findWrapped() {
	for (const y of [year, year - 1]) {
		const wrapped = await appView('com.suibari.nagi.getWrapped', { actor: did, year: String(y) });
		if (wrapped?.status === 'ready') return { did, year: String(y) };
	}
}

async function findOmikuji() {
	const omikuji =
		year >= 2027
			? await appView('com.suibari.nagi.getOmikuji', { actor: did, year: String(year) })
			: undefined;
	if (omikuji?.title && !omikuji.muted && !omikuji.unavailable) return { did, year: String(year) };
}

const targets = [
	['profile-card', { did }],
	['post-card', post ? { did, rkey: post.uri.split('/').pop(), kind: 'post' } : undefined],
	['advent-card', await findAdvent()],
	['wrapped-card', await findWrapped()],
	['omikuji-card', await findOmikuji()],
];

console.log(`共有画像の点検：${site}（点検に使うアカウント ${handle}、${year}年）`);
for (const [name, params] of targets) {
	console.log(`- ${name}`);
	for (const lang of ['ja', 'en']) {
		await expectLoads(name, lang);
		if (params) await expectImage(name, params, lang);
	}
	if (!params) console.log(`  - 中身のある画像は、いま点検に使えるデータが無いので省きました`);
}

if (failed) {
	console.error(
		'\n共有画像が作られていません。Vercel の関数のログ（Failed to generate … OGP、FUNCTION_INVOCATION_FAILED）を確かめてください。',
	);
	process.exit(1);
}
console.log('\n共有画像は正常です。');
