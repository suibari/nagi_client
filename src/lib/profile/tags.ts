const PROFILE_TAG_LIMIT = 3;
const PREFERRED_INTEREST_TAGS = 1;

function normalizeTag(value: string): string {
	return value
		.trim()
		.replace(/^[#＃]+/, '')
		.trim();
}

function uniqueTags(values: readonly string[], excluded = new Set<string>()): string[] {
	const result: string[] = [];
	const seen = new Set(excluded);
	for (const value of values) {
		const tag = normalizeTag(value);
		if (!tag) continue;
		const key = tag.toLocaleLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(tag);
	}
	return result;
}

/** PROFILE-06 */
export function selectProfileTags(
	analysisTags: readonly string[] = [],
	interestKeywords: readonly string[] = [],
	random: () => number = Math.random,
): string[] {
	const analysis = uniqueTags(analysisTags);
	const analysisKeys = new Set(analysis.map((tag) => tag.toLocaleLowerCase()));
	const interests = uniqueTags(interestKeywords, analysisKeys);

	for (let index = interests.length - 1; index > 0; index -= 1) {
		const swapIndex = Math.floor(random() * (index + 1));
		[interests[index], interests[swapIndex]] = [interests[swapIndex], interests[index]];
	}

	const interestCount = Math.min(
		interests.length,
		Math.max(PREFERRED_INTEREST_TAGS, PROFILE_TAG_LIMIT - analysis.length),
	);
	const analysisCount = Math.min(analysis.length, PROFILE_TAG_LIMIT - interestCount);
	return [...analysis.slice(0, analysisCount), ...interests.slice(0, interestCount)];
}
