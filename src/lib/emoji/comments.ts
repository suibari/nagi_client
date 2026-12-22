import type {
	EmojiCommentsView,
	EmojiCommentView,
	EmojiExplanationUpdateView,
	ReplacedEmojiExplanation,
} from '$lib/api/types';
import { EMOJI_COMMENT_COLLECTION_SCOPE } from '$lib/oauth/client';
import { repoScopesCover } from '$lib/optin/scope-optin';

const COMMENT_TYPE = 'com.suibari.nagi.getEmojiComments#commentView';
const UPDATE_TYPE = 'com.suibari.nagi.getEmojiComments#explanationUpdate';

/** 一覧の1行。仮のコメントは書いた本人の画面にだけ出す（EMOJI-19）。 */
export type EmojiCommentEntry =
	| { kind: 'comment'; comment: EmojiCommentView; pending: boolean }
	| { kind: 'update'; update: EmojiExplanationUpdateView };

export const isEmojiComment = (item: { $type?: string }): item is EmojiCommentView =>
	item.$type === COMMENT_TYPE;
export const isExplanationUpdate = (item: { $type?: string }): item is EmojiExplanationUpdateView =>
	item.$type === UPDATE_TYPE;

/**
 * AppView の一覧（ページをつないだもの）と仮のコメントから、出す並びを作る（EMOJI-17・EMOJI-18）。
 *
 * - 並びは AppView のまま（古い順）。知らない $type は落とす。
 * - hides が真のコメントを除く（公開の読み出しに落ちたときのミュート、この画面で消したもの）。
 * - 仮のコメントは、同じ URI が一覧に来ていなければ末尾に足す。
 * - 除いた結果つながった区切りは1つにまとめ、最初のコメントより前の区切りは出さない
 *   （AppView の「最初のコメントより前の更新には区切りを入れない」に合わせる）。
 */
export function buildCommentEntries(
	pages: EmojiCommentsView[],
	pending: EmojiCommentView[] = [],
	hides: (comment: EmojiCommentView) => boolean = () => false,
): EmojiCommentEntry[] {
	const raw: EmojiCommentEntry[] = [];
	const seen = new Set<string>();
	for (const page of pages) {
		for (const item of page.items) {
			if (isEmojiComment(item)) {
				if (seen.has(item.uri) || hides(item)) continue;
				seen.add(item.uri);
				raw.push({ kind: 'comment', comment: item, pending: false });
			} else if (isExplanationUpdate(item) && item.replaced?.length) {
				raw.push({ kind: 'update', update: { ...item, replaced: uniqueVersions(item.replaced) } });
			}
		}
	}
	for (const comment of pending) {
		if (seen.has(comment.uri) || hides(comment)) continue;
		seen.add(comment.uri);
		raw.push({ kind: 'comment', comment, pending: true });
	}

	const entries: EmojiCommentEntry[] = [];
	for (const entry of raw) {
		const last = entries.at(-1);
		if (entry.kind === 'update') {
			if (!last) continue;
			if (last.kind === 'update') {
				entries[entries.length - 1] = {
					kind: 'update',
					update: mergeUpdates(last.update, entry.update),
				};
				continue;
			}
		}
		entries.push(entry);
	}
	return entries;
}

/** 古い区切りと新しい区切りを1つにする。置き換わった版は新しい順を保つ。 */
function mergeUpdates(
	older: EmojiExplanationUpdateView,
	newer: EmojiExplanationUpdateView,
): EmojiExplanationUpdateView {
	return {
		...newer,
		updatedAt: newer.updatedAt > older.updatedAt ? newer.updatedAt : older.updatedAt,
		replaced: uniqueVersions([...newer.replaced, ...older.replaced]),
	};
}

/**
 * A→B→A のように同じ cid が2回置き換わることがある。開く本文は同じなので、新しいほうを1つ残す。
 * AppView も取り下げは cid 単位で見るので、どちらかが取り下げなら取り下げとして扱う。
 */
function uniqueVersions(versions: ReplacedEmojiExplanation[]): ReplacedEmojiExplanation[] {
	const byCid = new Map<string, ReplacedEmojiExplanation>();
	for (const version of versions) {
		const kept = byCid.get(version.cid);
		if (!kept) byCid.set(version.cid, version);
		else if (version.withdrawn && !kept.withdrawn)
			byCid.set(version.cid, { ...kept, withdrawn: true });
	}
	return [...byCid.values()];
}

/** トークンの scope でコメントを作って消せるか。permission set の展開形と明示形の両方を読む。 */
export const coversEmojiComments = (grantedScope: string) =>
	repoScopesCover(grantedScope, [EMOJI_COMMENT_COLLECTION_SCOPE]);
