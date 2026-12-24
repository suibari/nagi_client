import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { loadEnv } from 'vite';
import { resolveDeploymentKind, resolveOAuthDeployment } from './src/lib/oauth/deployment.ts';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ command, mode }) => {
	// mode は任意名に変更できるため、開発サーバーか本番ビルドかは command で判定する。
	const isDev = command === 'serve';
	const publicEnv = loadEnv(mode, '.', 'PUBLIC_');
	const deploymentEnv = loadEnv(mode, '.', '');
	const umamiWebsiteId =
		!isDev && resolveDeploymentKind(deploymentEnv) === 'production'
			? (publicEnv.PUBLIC_UMAMI_WEBSITE_ID?.trim() ?? '')
			: '';
	// Vercel Web Analytics は Vercel が配る /_vercel/insights を使う。Vercel 以外では読み込まない（SEO-08）。
	const vercelAnalytics = isDev || deploymentEnv.VERCEL === '1';
	const directAppView = publicEnv.PUBLIC_APPVIEW_DIRECT === 'true';
	const appViewTarget = publicEnv.PUBLIC_APPVIEW_URL || 'http://127.0.0.1:3202';
	const oauthDeployment = resolveOAuthDeployment(deploymentEnv);

	// 本番は https ホスト（appview・PDS・bsky.social）のみに接続するが、dev では
	// ローカル appview に http://localhost で接続する（XRPC も blob 画像も）ため、
	// dev のときだけ connect-src / img-src で許可する。
	return {
		define: {
			__NAGI_OAUTH_DEPLOYMENT__: JSON.stringify(oauthDeployment),
			__NAGI_UMAMI_WEBSITE_ID__: JSON.stringify(umamiWebsiteId),
			__NAGI_VERCEL_ANALYTICS__: JSON.stringify(vercelAnalytics),
		},
		// ブラウザからローカル AppView を直接参照すると、svelte-kit sync が生成した本番用
		// CSP を開発サーバーが再利用した際に拒否される。開発時は同一オリジンへ寄せ、
		// Vite が AppView へ転送することで CSP の生成タイミングに依存させない。
		server:
			isDev && directAppView
				? {
						proxy: {
							'/xrpc': { target: appViewTarget, changeOrigin: true },
							'/api/blob': { target: appViewTarget, changeOrigin: true },
							'/api/emoji-asset': { target: appViewTarget, changeOrigin: true },
							'/api/app-icon': { target: appViewTarget, changeOrigin: true },
							'/api/app-jacket': { target: appViewTarget, changeOrigin: true },
							'/api/bot-sprite': { target: appViewTarget, changeOrigin: true },
						},
					}
				: undefined,
		plugins: [
			tailwindcss(),
			sveltekit({
				compilerOptions: {
					// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
				},

				// index.html は検索向けにプリレンダリングしたトップページとして残す。
				// アプリ専用ルートだけ vercel.json から 200.html へ流し、未知のURLは404にする。
				adapter: adapter({ fallback: '200.html' }),

				prerender: {
					// entries() の列挙後に記事が削除されたり、プリレンダー側で AppView の
					// 取得に失敗するとブログ記事が404になる。記事だけをスキップし、
					// 未生成のブログは既存の /api/spa フォールバックで表示する。
					// 他のページの404やサーバーエラーは設定ミスを隠さないよう失敗させる。
					handleHttpError: ({ status, path, message }) => {
						if (status === 404 && /^\/blog\/did:[^/]+\/[^/]+$/.test(path)) {
							console.warn(`[seo] ブログ記事を生成できませんでした: ${message}`);
							return;
						}
						throw new Error(message);
					},
					/**
					 * ニュースのパーマリンクは、AppView から取った一覧で entries() を組み立てる。
					 * AppView が落ちている（あるいはまだこのエンドポイントを持っていない）ビルドでは
					 * 0件になり、SvelteKit は「プリレンダ対象なのに一度も到達しなかったルート」として
					 * ビルドを落とす。ニュースの一時的な不調でサイト全体のデプロイを止めたくないので、
					 * **このルートだけ**警告に落とす。
					 *
					 * 他のルートが未到達なら従来どおり失敗させる —— それはリンク漏れか設定ミスで、
					 * 黙って通すとそのURLが 404 のまま公開される。
					 */
					handleUnseenRoutes: ({ routes, message }) => {
						const unexpected = routes.filter(
							(route) => route !== '/news/[rkey]' && route !== '/blog/[did]/[rkey]',
						);
						if (unexpected.length) throw new Error(message);
						console.warn(
							`[seo] 記事ページが生成されませんでした: ${routes.join(', ')}。索引対象の取得状況を確認してください。`,
						);
					},
					/**
					 * ブログ記事の <link rel="site.standard.document" href="at://..."> は Bluesky が
					 * 記事カードを作るための目印で、クロール先ではない。crawler は <link> の href も
					 * URL として解決しようとして at:// で落ちるので、at:// だけを見逃す。
					 * rel に external を足しても crawler は飛ばすが、Bluesky 側がその形を読むかは
					 * 保証が無いため、mochott など既存実装と同じ単独の rel のままにしている。
					 */
					handleInvalidUrl: ({ href, message }) => {
						if (href.startsWith('at://')) return;
						throw new Error(message);
					},
				},

				// Content-Security-Policy を <meta> タグとして出力する。hash モードにより
				// SvelteKit が自身のインラインbootstrap scriptをビルド毎にハッシュ化するため、
				// 古いハッシュを手書きせずとも script-src を 'self' に保てる。atproto は任意の
				// PDS/OAuth ホストへ接続するため connect-src/img-src で https: を許可する。
				// frame-ancestors はヘッダ限定のため vercel.json の X-Frame-Options で対応。
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['self'],
						// SEO-08: 外部scriptはUmamiのトラッカーの配信元だけを許可する。
						'script-src': umamiWebsiteId ? ['self', 'https://cloud.umami.is'] : ['self'],
						// heic-to/csp は eval 不要のデコーダーを blob Worker で実行する。
						'worker-src': ['self', 'blob:'],
						'style-src': ['self', 'unsafe-inline'],
						// OAuth ループバックは localhost を拒否するため dev はページを 127.0.0.1 で開く。
						// appview も 127.0.0.1 で開くケースに備え、localhost と 127.0.0.1 の両方を許可する。
						'img-src': isDev
							? ['self', 'https:', 'data:', 'blob:', 'http://localhost:*', 'http://127.0.0.1:*']
							: ['self', 'https:', 'data:', 'blob:'],
						// 動画は video.bsky.app の HLS を再生する。hls.js は MSE の blob: URL を使い、
						// 投稿前のプレビューも添付ファイルの blob: URL で見せる。
						'media-src': ['self', 'https:', 'blob:'],
						'font-src': ['self', 'data:'],
						'connect-src': isDev
							? ['self', 'https:', 'data:', 'http://localhost:*', 'http://127.0.0.1:*']
							: ['self', 'https:', 'data:'],
						'base-uri': ['self'],
						'form-action': ['self'],
						'object-src': ['none'],
						'frame-src': ['self', 'https://www.youtube-nocookie.com'],
					},
				},
			}),
		],
		// 対象は UI を持たない純ロジック（facet 計算・URL 解釈・レコード組み立てなど）。
		// コンポーネントは jsdom を足すまで対象外なので、拾うのは .ts のテストだけにする。
		test: {
			include: ['src/**/*.test.ts', 'api/**/*.test.ts', 'og/**/*.test.ts', 'worker/**/*.test.ts'],
			environment: 'node',
		},
	};
});
