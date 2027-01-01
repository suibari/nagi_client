import { expect, test, type Locator, type Page } from '@playwright/test';

const SHARE_LABELS = ['Nagiでシェア', 'Blueskyでシェア', 'Xでシェア', 'リンクをコピー'];

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.setItem('nagi-locale', 'ja');
		const opened: string[] = [];
		Object.assign(window, { __opened: opened });
		window.open = ((url?: string | URL) => {
			opened.push(String(url));
			return null;
		}) as typeof window.open;
	});
});

async function expectShareActions(scope: Locator) {
	const group = scope.getByRole('group', { name: 'シェア' });
	await expect(group.getByRole('button')).toHaveText(SHARE_LABELS);
	return group;
}

const openedUrls = (page: Page) =>
	page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);

async function openAdventCard(page: Page) {
	await page.goto('/dev/advent');
	// シェアは本人のカードにだけ出る（SEASON-14）。
	await page.getByLabel('自分を7日のカードに選ばれた人にする').check();
	await page.getByRole('button', { name: /^12月7日/ }).click();
	return page.getByRole('dialog');
}

test('アドカレのカードは4つのシェアの操作をこの順で出し、BlueskyとXの投稿画面を開く（UI-13）', async ({
	page,
}) => {
	const dialog = await openAdventCard(page);
	const group = await expectShareActions(dialog);

	await group.getByRole('button', { name: 'Blueskyでシェア' }).click();
	await group.getByRole('button', { name: 'Xでシェア' }).click();
	const [bluesky, x] = (await openedUrls(page)).map((value) => new URL(value));
	expect(bluesky.origin + bluesky.pathname).toBe('https://bsky.app/intent/compose');
	expect(bluesky.searchParams.get('text')).toContain('/advent');
	expect(x.origin + x.pathname).toBe('https://x.com/intent/post');
	expect(x.searchParams.get('text')).toBeTruthy();
	expect(x.searchParams.get('url')).toContain('/advent');
	expect(x.searchParams.get('text')).not.toContain(x.searchParams.get('url')!);
});

test('ログインしていない人がNagiでシェアを押すとログインへ案内する（UI-13）', async ({ page }) => {
	const dialog = await openAdventCard(page);
	await (await expectShareActions(dialog)).getByRole('button', { name: 'Nagiでシェア' }).click();
	await expect(page).toHaveURL(/\/login$/);
	await expect(page.getByText('ログインするとNagiでシェアできます')).toBeVisible();
});

test('名刺はプロフィールURLを4つの操作でシェアでき、画像の保存も残す（CARD-08）', async ({
	page,
	context,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('/dev/name-card');
	await page.getByRole('button', { name: '拡大モーダルを開く' }).click();
	const dialog = page.getByRole('dialog');
	const group = await expectShareActions(dialog);
	await expect(dialog.getByRole('button', { name: '画像を保存' })).toBeVisible();

	await group.getByRole('button', { name: 'リンクをコピー' }).click();
	await expect(group.getByRole('button', { name: 'コピーしました' })).toBeVisible();
	const copied = await page.evaluate(() => navigator.clipboard.readText());
	expect(new URL(copied).pathname).toMatch(/^\/profile\/did:/);
});
