import type { Facet } from '$lib/api/types';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const MENTION = 'app.bsky.richtext.facet#mention';
const CARRIED_TYPES = new Set([
	MENTION,
	'blue.moji.richtext.facet',
	'com.suibari.nagi.richtext#bluemoji',
]);
const DROPPED_TYPES = new Set(['app.bsky.richtext.facet#link', 'app.bsky.richtext.facet#tag']);

const featureType = (feature: unknown) =>
	typeof feature === 'object' && feature !== null
		? (feature as { $type?: unknown }).$type
		: undefined;

/** カスタム絵文字かメンションの facet だけを当て直す（リンクのラベルは訳されるため扱わない）。 */
function carried(facet: Facet) {
	const types = facet.features.map(featureType);
	return (
		types.some((type) => typeof type === 'string' && CARRIED_TYPES.has(type)) &&
		!types.some((type) => typeof type === 'string' && DROPPED_TYPES.has(type))
	);
}

const HANDLE_CHAR = /[A-Za-z0-9-]/;
const ALNUM = /[A-Za-z0-9]/;

/** text 中の token の出現位置（UTF-16 の添字）。メンションはハンドルの途中に当たらないものだけ。 */
function occurrences(text: string, token: string): number[] {
	const mention = token.startsWith('@');
	const found: number[] = [];
	let from = 0;
	for (;;) {
		const index = text.indexOf(token, from);
		if (index < 0) return found;
		const end = index + token.length;
		const before = text[index - 1] ?? '';
		const after = text[end] ?? '';
		const bounded =
			!mention ||
			(!HANDLE_CHAR.test(before) &&
				before !== '.' &&
				!HANDLE_CHAR.test(after) &&
				!(after === '.' && ALNUM.test(text[end + 1] ?? '')));
		if (bounded) {
			found.push(index);
			from = end;
		} else {
			from = index + 1;
		}
	}
}

const byteOffset = (text: string, index: number) => encoder.encode(text.slice(0, index)).length;

/**
 * 原文 facet のうちカスタム絵文字とメンションを、訳文中の同じ文字列へ当て直す（I18N-05）。
 * 返す facet の範囲は訳文のバイト位置で、重なりを含まず byteStart 順に並ぶ。
 */
export function reapplyTranslationFacets(
	originalText: string,
	facets: Facet[] | undefined,
	translatedText: string,
): Facet[] {
	if (!facets?.length || !translatedText) return [];
	const originalBytes = encoder.encode(originalText);
	const byToken = new Map<string, Facet[]>();
	for (const facet of facets) {
		const { byteStart, byteEnd } = facet.index;
		if (!carried(facet) || byteStart < 0 || byteEnd <= byteStart) continue;
		if (byteEnd > originalBytes.length) continue;
		const token = decoder.decode(originalBytes.slice(byteStart, byteEnd));
		if (!token.trim()) continue;
		const list = byToken.get(token) ?? [];
		list.push(facet);
		byToken.set(token, list);
	}

	const placed: { start: number; end: number; facet: Facet }[] = [];
	for (const [token, tokenFacets] of byToken) {
		const target = occurrences(translatedText, token);
		if (!target.length) continue;
		const source = occurrences(originalText, token).map((index) => byteOffset(originalText, index));
		const ordered = [...tokenFacets].sort((a, b) => a.index.byteStart - b.index.byteStart);
		// 出現数が同じなら原文で facet の付いていた出現と同じ順番へ。違えば対応が分からないので先頭から。
		const aligned = ordered.map((facet) => source.indexOf(facet.index.byteStart));
		const slots =
			source.length === target.length && aligned.every((slot) => slot >= 0)
				? aligned
				: ordered.map((_, order) => order);
		ordered.forEach((facet, order) => {
			const slot = slots[order];
			if (slot < 0 || slot >= target.length) return;
			const start = byteOffset(translatedText, target[slot]);
			placed.push({ start, end: start + encoder.encode(token).length, facet });
		});
	}

	placed.sort((a, b) => a.start - b.start);
	const result: Facet[] = [];
	let last = 0;
	for (const { start, end, facet } of placed) {
		if (start < last) continue;
		result.push({ ...facet, index: { byteStart: start, byteEnd: end } });
		last = end;
	}
	return result;
}
