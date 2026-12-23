// vercel.json の rewrites / headers を Worker 側で解釈する（スパイク専用）。
// Vercel と同じく「静的ファイルが無いときだけ rewrite」になるのは、Workers static assets が
// アセット一致を先に返し、一致しない要求だけ Worker を起動するため。
import vercel from '../../vercel.json';

type Rule = { source: string; has?: { type: string; value: string }[] };

function compile(source: string) {
	let pattern = source
		.replace(/\/:([a-zA-Z]+)\*/g, '(?:/(?<$1>.*))?')
		.replace(/:([a-zA-Z]+)/g, '(?<$1>[^/]+)');
	return new RegExp(`^${pattern}$`);
}

const rewrites = vercel.rewrites.map((r) => ({ ...r, re: compile(r.source) }));
const headerRules = (
	vercel.headers as (Rule & { headers: { key: string; value: string }[] })[]
).map((r) => ({ ...r, re: compile(r.source) }));

const hostOk = (rule: Rule, host: string) =>
	(rule.has ?? []).every((h) => h.type !== 'host' || h.value === host);

export function matchRewrite(url: URL) {
	for (const r of rewrites) {
		const m = r.re.exec(url.pathname);
		if (!m) continue;
		const params = m.groups ?? {};
		const dest = r.destination.replace(/:([a-zA-Z]+)/g, (_, k) => params[k] ?? '');
		const target = new URL(dest, url);
		// Vercel は元の query も rewrite 先へ引き継ぐ。
		for (const [k, v] of url.searchParams)
			if (!target.searchParams.has(k)) target.searchParams.append(k, v);
		return target;
	}
}

export function applyHeaders(url: URL, response: Response) {
	const out = new Response(response.body, response);
	for (const rule of headerRules) {
		if (!rule.re.test(url.pathname) || !hostOk(rule, url.hostname)) continue;
		for (const { key, value } of rule.headers) {
			// 関数が付けた Cache-Control は headers より優先（vercel の挙動、design.md D8）。
			if (key.toLowerCase() === 'cache-control' && response.headers.has('cache-control')) continue;
			out.headers.set(key, value);
		}
	}
	return out;
}

export { headerRules };
