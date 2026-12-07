export interface FeedArrival {
	uri: string;
	authorDid: string;
}

const MAX_REMEMBERED = 200;

/**
 * 新着の音を鳴らす投稿を選ぶ。自分の投稿と、すでに音を鳴らした投稿は除く。
 * `announced` は複数のタブで共有する、鳴らし済みの投稿URI（古い順）。
 */
export function arrivalsToAnnounce(
	arrivals: readonly FeedArrival[],
	selfDid: string | undefined,
	announced: readonly string[],
): string[] {
	const seen = new Set(announced);
	return [
		...new Set(
			arrivals
				.filter((arrival) => arrival.authorDid !== selfDid && !seen.has(arrival.uri))
				.map((arrival) => arrival.uri),
		),
	];
}

export function rememberAnnounced(announced: readonly string[], uris: readonly string[]): string[] {
	return [...announced, ...uris].slice(-MAX_REMEMBERED);
}

/**
 * 未読数が増えたとき、通知の音を鳴らすか。タブごとの直前の件数に加えて、
 * 複数のタブで共有する直近の件数より増えたときだけ鳴らす（別のタブがもう鳴らしている）。
 */
export function unreadIncreased(
	count: number,
	previous: number | undefined,
	shared: number | undefined,
): boolean {
	if (previous === undefined) return false;
	return count > previous && count > (shared ?? 0);
}
