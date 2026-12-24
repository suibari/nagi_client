/**
 * vercel.json の rewrites・redirects・headers を Worker で解釈する（SEO-05）。
 * 移行の間は vercel.json を唯一の表とし、Vercel と Worker で同じ規則を使う。
 */
export type VercelConfig = {
	headers: { source: string; has?: Condition[]; headers: { key: string; value: string }[] }[];
	redirects: { source: string; destination: string; permanent?: boolean }[];
	rewrites: { source: string; destination: string }[];
};
type Condition = { type: string; value: string };

/** Vercel の source（path-to-regexp の一部と正規表現のグループ）を正規表現にする。 */
export function compileSource(source: string) {
	let pattern = '';
	for (let i = 0; i < source.length;) {
		const rest = source.slice(i);
		const segment = /^\/:([A-Za-z]+)\*/.exec(rest);
		if (segment) {
			pattern += `(?:/(?<${segment[1]}>.*))?`;
			i += segment[0].length;
			continue;
		}
		const param = /^:([A-Za-z]+)/.exec(rest);
		if (param) {
			pattern += `(?<${param[1]}>[^/]+)`;
			i += param[0].length;
			continue;
		}
		if (rest.startsWith('(.*)')) {
			pattern += '(.*)';
			i += 4;
			continue;
		}
		pattern += source[i].replace(/[.+?^${}()|[\]\\*]/g, '\\$&');
		i += 1;
	}
	return new RegExp(`^${pattern}$`);
}

const fill = (destination: string, params: Record<string, string | undefined>) =>
	destination.replace(/:([A-Za-z]+)/g, (_, key: string) => params[key] ?? '');

export function createRoutes(config: VercelConfig) {
	const rewrites = config.rewrites.map((rule) => ({ ...rule, re: compileSource(rule.source) }));
	const redirects = config.redirects.map((rule) => ({ ...rule, re: compileSource(rule.source) }));
	const headers = config.headers.map((rule) => ({ ...rule, re: compileSource(rule.source) }));

	return {
		/** 最初に一致した rewrite の行き先。元の問い合わせは、行き先に無い名前だけ引き継ぐ（Vercel と同じ）。 */
		rewrite(url: URL): URL | undefined {
			for (const rule of rewrites) {
				const match = rule.re.exec(url.pathname);
				if (!match) continue;
				const target = new URL(fill(rule.destination, match.groups ?? {}), url);
				for (const [key, value] of url.searchParams) {
					if (!target.searchParams.has(key)) target.searchParams.append(key, value);
				}
				return target;
			}
		},

		redirect(url: URL): Response | undefined {
			for (const rule of redirects) {
				const match = rule.re.exec(url.pathname);
				if (!match) continue;
				const target = new URL(fill(rule.destination, match.groups ?? {}), url);
				target.search = url.search;
				return new Response(null, {
					status: rule.permanent ? 308 : 307,
					headers: { Location: target.pathname + target.search },
				});
			}
		},

		/**
		 * Worker の応答に headers の規則を当てる（`_headers` は Worker の応答に付かない）。
		 * 応答が自分で付けた Cache-Control は規則より優先する（Vercel と同じ、seo-deployment D8）。
		 */
		applyHeaders(url: URL, response: Response): Response {
			const out = new Response(response.body, response);
			const own = response.headers.has('cache-control');
			for (const rule of headers) {
				if (!rule.re.test(url.pathname)) continue;
				// vercel.json で使っている条件は host だけ。知らない条件の規則は当てない。
				const conditions = rule.has ?? [];
				if (conditions.some((c) => c.type !== 'host' || c.value !== url.hostname)) continue;
				for (const { key, value } of rule.headers) {
					if (own && key.toLowerCase() === 'cache-control') continue;
					out.headers.set(key, value);
				}
			}
			return out;
		},
	};
}
