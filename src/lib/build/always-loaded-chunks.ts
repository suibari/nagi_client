import type { Plugin } from 'vite';

/** Rolldown の `ChunkingContext.getModuleInfo` が返す情報のうち、ここで読む部分。 */
export interface ModuleGraphInfo {
	importedIds: readonly string[];
	dynamicallyImportedIds: readonly string[];
	importers: readonly string[];
	dynamicImporters: readonly string[];
}

export interface ChunkingContextLike {
	getModuleInfo(moduleId: string): ModuleGraphInfo | null;
}

const normalize = (id: string) => id.replace(/\\/g, '/');

/** SvelteKit が生成する、全ルートの読み込み関数を持つモジュール。 */
const isRouteManifest = (id: string) => normalize(id).endsWith('/generated/client-optimized/app.js');

/** どのページでも最初に読むモジュール：SvelteKitのクライアント本体・ルート表・ルートレイアウト。 */
const isAlwaysLoadedRoot = (id: string) => {
	const n = normalize(id);
	return (
		isRouteManifest(n) ||
		n.endsWith('/generated/client-optimized/nodes/0.js') ||
		n.endsWith('/@sveltejs/kit/src/runtime/client/entry.js')
	);
};

/**
 * どのページでも静的importで読み込まれるモジュールの集合を返す。
 * `start` はグラフのどこか1点で、そこから辿れる全体から起点を探す。
 */
export function collectAlwaysLoaded(start: string, ctx: ChunkingContextLike): Set<string> {
	const all = new Set<string>();
	const queue = [start];
	while (queue.length) {
		const id = queue.pop()!;
		if (all.has(id)) continue;
		all.add(id);
		const info = ctx.getModuleInfo(id);
		if (!info) continue;
		queue.push(
			...info.importedIds,
			...info.dynamicallyImportedIds,
			...info.importers,
			...info.dynamicImporters,
		);
	}

	const loaded = new Set<string>();
	const pending = [...all].filter(isAlwaysLoadedRoot);
	while (pending.length) {
		const id = pending.pop()!;
		if (loaded.has(id)) continue;
		loaded.add(id);
		pending.push(...(ctx.getModuleInfo(id)?.importedIds ?? []));
	}
	return loaded;
}

export type AlwaysLoadedChunk = 'vendor' | 'app';

/**
 * 常に読むモジュールを、依存パッケージ（vendor）と自前のコード（app）の2つに分ける。
 * それ以外は null を返し、Rolldown の自動分割に任せる。
 */
export function alwaysLoadedChunkName(id: string, alwaysLoaded: Set<string>): AlwaysLoadedChunk | null {
	if (!alwaysLoaded.has(id)) return null;
	// ルート表は各ルートの動的importを持つ。ルートから静的importされるチャンクに入れると、
	// SvelteKitの find_deps が動的import側で先に訪問済みにし、HTMLのmodulepreloadとCSSが漏れる。
	if (isRouteManifest(id)) return null;
	return normalize(id).includes('/node_modules/') ? 'vendor' : 'app';
}

function groups() {
	const cache = new WeakMap<object, Set<string>>();
	const alwaysLoaded = (id: string, ctx: ChunkingContextLike) => {
		let set = cache.get(ctx);
		if (!set) {
			set = collectAlwaysLoaded(id, ctx);
			cache.set(ctx, set);
		}
		return set;
	};
	const group = (chunk: AlwaysLoadedChunk, priority: number) => ({
		name: (id: string, ctx: ChunkingContextLike) =>
			alwaysLoadedChunkName(id, alwaysLoaded(id, ctx)) === chunk ? chunk : null,
		// vendor を先に取らせる。app のグループが依存を再帰的に取り込むときに、
		// すでに vendor へ入ったパッケージは app へ移らない。
		priority,
	});
	return [group('vendor', 20), group('app', 10)];
}

/**
 * クライアントのビルドだけ、常に読むモジュールを少数のチャンクに束ねる（設計：seo-deployment D12）。
 * SvelteKit はサーバー用のビルドを先に行い、その中でクライアントを別に組むため、
 * `config` の時点で `build.ssr` を見てクライアント側だけに設定を足す。
 */
export function alwaysLoadedChunks(): Plugin {
	return {
		name: 'nagi:always-loaded-chunks',
		enforce: 'post',
		config(config) {
			if (config.build?.ssr) return;
			return { build: { rolldownOptions: { output: { codeSplitting: { groups: groups() } } } } };
		},
	};
}
