/** 欄に入った値から、先頭の @ と末尾のユーザーのドメインを外す。外したあとにドットが残るときは外さない。 */
export function toHandleName(value: string, domain: string | undefined): string {
	const withoutAt = value.replace(/^\s*@/, '');
	if (!domain) return withoutAt;
	const suffix = `.${domain}`.toLowerCase();
	const trimmed = withoutAt.trim();
	if (!trimmed.toLowerCase().endsWith(suffix)) return withoutAt;
	const name = trimmed.slice(0, -suffix.length);
	return name && !name.includes('.') ? name : withoutAt;
}

/** ログインで送る値。サーバーは名前だけだとホスト名を付けて探すので、ユーザーのドメインを画面で付ける。 */
export function loginIdentifier(value: string, domain: string | undefined): string {
	const trimmed = value.trim().replace(/^@/, '');
	if (!trimmed || !domain || /^did:|[@.]/.test(trimmed)) return trimmed;
	return `${trimmed}.${domain}`.toLowerCase();
}

/** 直した値が前と同じだと、Svelteは欄を書き換えない。貼った文字が残らないよう、欄もそろえる。 */
export function syncHandleField(id: string, name: string): void {
	const input = document.getElementById(id);
	if (input instanceof HTMLInputElement && input.value !== name) input.value = name;
}
