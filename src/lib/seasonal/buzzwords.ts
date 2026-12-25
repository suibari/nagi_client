import { postPageHref } from '$lib/feed/post-follow.svelte';

/** 日本語の言葉は「」、それ以外は “” で囲む。 */
export const quoteBuzzword = (term: string) =>
	/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(term)
		? `「${term}」`
		: `“${term}”`;

// 材料は Nagi の公開投稿だけなので、その形の AT-URI だけをリンクにする。
const NAGI_POST_URI =
	/^at:\/\/did:[a-z]+:[A-Za-z0-9._:%-]+\/com\.suibari\.nagi\.post\/[A-Za-z0-9._~:-]{1,512}$/;

/** 流行語大賞の言葉から元の投稿へのリンク先（SEASON-25）。無い・不正な形なら undefined。 */
export function buzzwordPostHref(postUri: unknown): string | undefined {
	if (typeof postUri !== 'string' || !NAGI_POST_URI.test(postUri)) return undefined;
	return postPageHref({ uri: postUri });
}
