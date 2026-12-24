import { describe, expect, it } from 'vitest';
import {
	alwaysLoadedChunkName,
	alwaysLoadedChunks,
	collectAlwaysLoaded,
	type ModuleGraphInfo,
} from './always-loaded-chunks';

const root = '/repo';
const app = `${root}/.svelte-kit/generated/client-optimized/app.js`;
const layout = `${root}/.svelte-kit/generated/client-optimized/nodes/0.js`;
const page = `${root}/.svelte-kit/generated/client-optimized/nodes/2.js`;
const lazy = `${root}/.svelte-kit/generated/client-optimized/nodes/9.js`;
const entry = `${root}/node_modules/@sveltejs/kit/src/runtime/client/entry.js`;
const client = `${root}/node_modules/@sveltejs/kit/src/runtime/client/client.js`;
const sidebar = `${root}/src/lib/components/shell/SidebarLeft.svelte`;
const icon = `${root}/src/lib/components/Icon.svelte`;
const atproto = `${root}/node_modules/@atproto/api/dist/index.js`;
const feed = `${root}/src/lib/components/FeedHome.svelte`;
const editor = `${root}/node_modules/@codemirror/view/dist/index.js`;
const hls = `${root}/node_modules/hls.js/dist/hls.mjs`;

function graph(edges: Record<string, { imports?: string[]; dynamic?: string[] }>) {
	const infos = new Map<string, ModuleGraphInfo>();
	const get = (id: string) => {
		let info = infos.get(id);
		if (!info) {
			info = { importedIds: [], dynamicallyImportedIds: [], importers: [], dynamicImporters: [] };
			infos.set(id, info);
		}
		return info as {
			importedIds: string[];
			dynamicallyImportedIds: string[];
			importers: string[];
			dynamicImporters: string[];
		};
	};
	for (const [from, { imports = [], dynamic = [] }] of Object.entries(edges)) {
		get(from);
		for (const to of imports) {
			get(from).importedIds.push(to);
			get(to).importers.push(from);
		}
		for (const to of dynamic) {
			get(from).dynamicallyImportedIds.push(to);
			get(to).dynamicImporters.push(from);
		}
	}
	return { getModuleInfo: (id: string) => infos.get(id) ?? null };
}

const ctx = graph({
	[entry]: { imports: [client] },
	[app]: { dynamic: [layout, page, lazy] },
	[layout]: { imports: [sidebar, client, atproto] },
	[sidebar]: { imports: [icon] },
	[page]: { imports: [feed, icon] },
	[lazy]: { imports: [editor], dynamic: [hls] },
});

describe('collectAlwaysLoaded', () => {
	it('どこから辿っても、entry・ルート表・ルートレイアウトの静的閉包を返す', () => {
		for (const start of [icon, hls, page]) {
			expect([...collectAlwaysLoaded(start, ctx)].sort()).toEqual(
				[entry, client, app, layout, sidebar, icon, atproto].sort(),
			);
		}
	});

	it('個別ページや遅延読み込みの依存を含めない', () => {
		const set = collectAlwaysLoaded(icon, ctx);
		for (const id of [page, feed, lazy, editor, hls]) expect(set.has(id)).toBe(false);
	});
});

describe('alwaysLoadedChunkName', () => {
	const set = collectAlwaysLoaded(icon, ctx);

	it('依存パッケージは vendor、自前のコードは app に入れる', () => {
		expect(alwaysLoadedChunkName(atproto, set)).toBe('vendor');
		expect(alwaysLoadedChunkName(client, set)).toBe('vendor');
		expect(alwaysLoadedChunkName(sidebar, set)).toBe('app');
		expect(alwaysLoadedChunkName(layout, set)).toBe('app');
	});

	it('ルート表は束ねない（各ルートが静的importするとmodulepreloadとCSSが漏れる）', () => {
		expect(alwaysLoadedChunkName(app, set)).toBeNull();
	});

	it('常に読むもの以外は自動分割に任せる', () => {
		expect(alwaysLoadedChunkName(feed, set)).toBeNull();
		expect(alwaysLoadedChunkName(hls, set)).toBeNull();
	});

	it('Windowsのパス区切りでも判定する', () => {
		const win = new Set([`C:\\repo\\node_modules\\@atproto\\api\\dist\\index.js`]);
		expect(alwaysLoadedChunkName(`C:\\repo\\node_modules\\@atproto\\api\\dist\\index.js`, win)).toBe(
			'vendor',
		);
	});
});

describe('alwaysLoadedChunks', () => {
	const config = (ssr: boolean | undefined) => {
		const hook = alwaysLoadedChunks().config as (c: object) => unknown;
		return hook({ build: { ssr } }) as
			| { build: { rolldownOptions: { output: { codeSplitting: { groups: unknown[] } } } } }
			| undefined;
	};

	it('サーバー用のビルドには設定を足さない', () => {
		expect(config(true)).toBeUndefined();
	});

	it('クライアントのビルドに vendor を優先したグループを足す', () => {
		const groups = config(undefined)!.build.rolldownOptions.output.codeSplitting.groups as {
			name: (id: string, c: typeof ctx) => string | null;
			priority: number;
		}[];
		expect(groups.map((g) => g.priority)).toEqual([20, 10]);
		expect(groups.map((g) => g.name(atproto, ctx))).toEqual(['vendor', null]);
		expect(groups.map((g) => g.name(sidebar, ctx))).toEqual([null, 'app']);
		expect(groups.map((g) => g.name(feed, ctx))).toEqual([null, null]);
	});
});
