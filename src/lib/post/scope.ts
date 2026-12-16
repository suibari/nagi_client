/**
 * 投稿範囲。右へ行くほど届く範囲が広がる排他的な4段階で、投稿範囲モーダルの
 * ゲージUIと1対1で対応する。
 *
 * - kossori: 共有タイムラインに本文を出さない（レコードの `kossori: true`）
 * - list:    ホームリストの人にだけ出す（本人の PDS のリスト限定の space に置く。POST-14）
 * - feed:    フィードに出す
 * - external: feed に加えて、Bluesky にもクロスポストする
 *
 * 独立したトグルを並べず1本の軸にしている理由は POST-01 を参照。
 *
 * standard.site への記事公開はこの軸には乗らない。「どこまで届けるか」ではなく
 * 「何を書くか」なので、投稿モーダルの書き方タブ（ブログ）が担っている。
 */
export type PostScope = 'kossori' | 'list' | 'feed' | 'external';

export const POST_SCOPES: PostScope[] = ['kossori', 'list', 'feed', 'external'];

const SCOPE_KEY = 'nagi-last-post-scope';

/** 自分とリストの人しか居ない場所。従来のホームタブと同じくこっそりを既定にする。 */
const HOME_LIKE = new Set<string>(['/', '/feed']);

function read(key: string): string | null {
	if (typeof window === 'undefined') return null;
	try {
		return window.localStorage.getItem(key);
	} catch {
		return null;
	}
}

export function getLastPostScope(): PostScope | null {
	const stored = read(SCOPE_KEY);
	if (stored === 'kossori' || stored === 'list' || stored === 'feed' || stored === 'external')
		return stored;
	return null;
}

export function setLastPostScope(scope: PostScope) {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.setItem(SCOPE_KEY, scope);
	} catch {
		// 保存できなくても投稿自体には影響しない。
	}
}

/** 保存済みの選択を優先し、無ければ呼び出し元の画面別既定値を使う。 */
export function restorePostScope(defaultScope: PostScope): PostScope {
	return getLastPostScope() ?? defaultScope;
}

/**
 * 外部公開権限の確認中は、保存済みの external を feed へ落とさない。
 * 確認が終わって実際に利用不能だと確定した場合だけ安全側へ狭める。
 */
export function scopeAfterExternalEligibility(
	scope: PostScope,
	readinessLoaded: boolean,
	externalEligible: boolean,
): PostScope {
	return scope === 'external' && readinessLoaded && !externalEligible ? 'feed' : scope;
}

/**
 * リストを選べないと確定したら、前回の list を kossori へ狭める（POST-01）。feed へ落とすと
 * ホームリストの人だけのつもりの投稿を全員に出してしまう。確認中は list のまま待つ。
 */
export function scopeAfterListEligibility(
	scope: PostScope,
	readinessLoaded: boolean,
	listEligible: boolean,
): PostScope {
	return scope === 'list' && readinessLoaded && !listEligible ? 'kossori' : scope;
}

/**
 * そのページで投稿を始めたときの既定の投稿範囲。
 * 端末に前回選択した投稿範囲が保存されている場合はそれを優先し、
 * 未保存の場合はページに応じた既定値（ホーム等はこっそり）を使用する。
 */
export function defaultScopeForPath(pathname: string): PostScope {
	return restorePostScope(HOME_LIKE.has(pathname) ? 'kossori' : 'feed');
}

/**
 * 公開スレッドへ返信するときの投稿範囲。AppView はこっそり・リスト限定のスレッドの外に
 * こっそり・リスト限定の投稿を置かせないので、そのままでは送れない（POST-02・POST-15）。
 *
 * まだ何も書いていなければフィードへ切り替える。書きかけの本文があるときは、
 * 範囲を絞ったつもりで書いた内容を黙って公開しないよう、そのまま残して呼び出し側で送信を止める。
 */
export function scopeForPublicReply(scope: PostScope, hasContent: boolean): PostScope {
	return (scope === 'kossori' || scope === 'list') && !hasContent ? 'feed' : scope;
}
