import { expect, test, type Page } from '@playwright/test';
import board from './fixtures/card-board.json' with { type: 'json' };

async function mockBoard(page: Page) {
	const wants: { card: { volume: number; id: number }; wanted: boolean }[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/com.suibari.nagi.getCardBoard**', (route) =>
		route.fulfill({ json: board }),
	);
	await page.route('**/xrpc/com.suibari.nagi.putCardWant**', async (route) => {
		const body = route.request().postDataJSON();
		wants.push(body);
		await route.fulfill({ json: { wanted: body.wanted } });
	});
	return wants;
}

test('おすそわけボードはお店として開き、ほしい人がいることを真偽値だけで示す', async ({ page }) => {
	await mockBoard(page);
	await page.goto('/dev/e2e/card-board');
	await expect(page.getByRole('heading', { name: 'おすそわけ屋さん' })).toBeVisible();
	await expect(
		page.getByText(
			'いらっしゃい！3枚は手元に残して、4枚目からあずかるよ。引いた4枚目は自動で並べておくね',
		),
	).toBeVisible();
	// ほしいの知らせは文言を並べず、絞り込みの「ほしい」の印だけで示す。
	const filters = page.getByRole('group', { name: '表示するカード' });
	await expect(filters.getByRole('button', { name: /^ほしい\s*（お知らせあり）$/ })).toBeVisible();
	await expect(filters.locator('.filter-dot')).toHaveCount(1);
	await expect(page.getByText('ほしいカードがあります')).toHaveCount(0);
	await expect(filters.getByRole('button', { name: 'おすそわけできる' })).toHaveCount(0);
	// 4枚目以降の余りをまとめて置く。
	await expect(
		page.getByRole('button', { name: '3枚ずつ残してまとめておすそわけ（3枚・+3 Ƶ）' }),
	).toBeVisible();
	// 人数は出さない。
	const wantedNotes = page.locator('.wanted-note');
	await expect(wantedNotes).toHaveCount(2);
	await expect(wantedNotes.first()).toHaveText(/^♥ほしい人がいます$/);
	// 1枚ずつのボタンは、ほしい人がいて4枚目以降がある手持ちにだけ出す。
	const single = board.cards.filter((e) => e.wantedByOthers && e.donatable > 0).length;
	const spareOnly = board.cards.filter((e) => !e.wantedByOthers && e.donatable > 0).length;
	const wantedButKept = board.cards.filter((e) => e.wantedByOthers && e.donatable === 0).length;
	expect(spareOnly).toBeGreaterThan(0);
	expect(wantedButKept).toBeGreaterThan(0);
	await expect(page.locator('.donate-one')).toHaveCount(single);
});

test('未所持のカードに「ほしい」を付け外しできる', async ({ page }) => {
	const wants = await mockBoard(page);
	await page.goto('/dev/e2e/card-board');
	// ロケールが ja なのでカード名も日本語。名前は定義から取る。
	const name = board.cards.find((e) => e.card.id === 7)!.card.nameJa;
	const toggle = page.getByRole('button', { name: `${name}に「ほしい」を付ける` });
	await toggle.click();
	await expect(page.getByRole('button', { name: `${name}の「ほしい」を外す` })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	expect(wants).toEqual([{ card: { volume: 1, id: 7 }, wanted: true }]);
	await page.getByRole('button', { name: `${name}の「ほしい」を外す` }).click();
	await expect(toggle).toHaveAttribute('aria-pressed', 'false');
	expect(wants.at(-1)).toEqual({ card: { volume: 1, id: 7 }, wanted: false });
});

test('「ほしい」で絞り込むと、付けたカードとほしい人がいる手持ちだけになる', async ({ page }) => {
	await mockBoard(page);
	await page.goto('/dev/e2e/card-board');
	await page
		.getByRole('group', { name: '表示するカード' })
		.getByRole('button', { name: /^ほしい/ })
		.click();
	const expected = board.cards.filter(
		(e) => e.wanted || (e.wantedByOthers && e.donatable > 0),
	).length;
	await expect(page.locator('.grid > li')).toHaveCount(expected);
});

test('引いた1枚がボードに並んだら、引いた画面で Ƶ とボードへの入口を示す', async ({ page }) => {
	await mockBoard(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/dev/e2e/card-board?draw');
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText('4枚目だから、おすそわけ屋さんにあずけたよ')).toBeVisible();
	await expect(dialog.getByRole('link', { name: 'おすそわけ屋さんを見る →' })).toHaveAttribute(
		'href',
		'/cards?tab=board',
	);
});

test('動きを減らす設定では、あずけた案内と新しい色・レベルアップをすぐ示す（CARD-15）', async ({
	page,
}) => {
	await mockBoard(page);
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/dev/e2e/card-board?draw');
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('status').filter({ hasText: 'レベルアップ！' })).toHaveText(
		/レベルアップ！\s*銀/,
	);
	await expect(dialog.locator('.card[data-drawn-tier="silver"]')).toHaveCount(1);
	await expect(dialog.locator('.draw-spin.spinning')).toHaveCount(0);
	await expect(dialog.getByText('4枚目だから、おすそわけ屋さんにあずけたよ')).toBeVisible();
	// ボードの一覧のカードには色を付けない。
	await expect(page.locator('.grid .card[data-drawn-tier]')).toHaveCount(0);
});

test('パックを開けると、表を見せ、あずけた案内の後に回って新しい色になる（CARD-14・CARD-15）', async ({
	page,
}) => {
	test.setTimeout(40_000);
	await mockBoard(page);
	await page.goto('/dev/e2e/card-board?draw');
	const dialog = page.getByRole('dialog');
	// パックは揺れ続けて止まらないので、位置の安定を待たずに押す。
	await dialog.getByRole('button', { name: 'パックを開ける' }).click({ force: true });
	const notice = dialog.getByText('4枚目だから、おすそわけ屋さんにあずけたよ');
	const spinning = dialog.locator('.draw-spin.spinning');
	// 表になってすぐは、案内も回転もまだ。
	await expect(dialog.locator('.draw-stage.revealed')).toHaveCount(1, { timeout: 15_000 });
	await expect(notice).toHaveCount(0);
	await expect(spinning).toHaveCount(0);
	// 案内が先に出て、回っている間は前の色（N の4枚目なので色なし）のまま。
	await expect(notice).toBeVisible({ timeout: 10_000 });
	await expect(spinning).toHaveCount(0);
	await expect(spinning).toHaveCount(1, { timeout: 10_000 });
	await expect(notice).toBeVisible();
	await expect(dialog.locator('.card[data-drawn-tier]')).toHaveCount(0);
	await expect(dialog.getByText('レベルアップ！')).toHaveCount(0);
	// 回り終えたら銀になり、見出しの場所でレベルアップを示す。
	await expect(spinning).toHaveCount(0, { timeout: 5_000 });
	await expect(dialog.locator('.card[data-drawn-tier="silver"]')).toHaveCount(1);
	await expect(dialog.getByRole('status').filter({ hasText: 'レベルアップ！' })).toBeVisible();
	const box = await dialog.locator('.card').boundingBox();
	expect(box?.width ?? 0).toBeGreaterThan(200);
});

test('スキップすると、回さずに最後の状態を示す', async ({ page }) => {
	await mockBoard(page);
	await page.goto('/dev/e2e/card-board?draw');
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'スキップ' }).click();
	await expect(dialog.locator('.card[data-drawn-tier="silver"]')).toHaveCount(1);
	await expect(dialog.getByText('4枚目だから、おすそわけ屋さんにあずけたよ')).toBeVisible();
	await expect(dialog.getByRole('status').filter({ hasText: 'レベルアップ！' })).toBeVisible();
	await expect(dialog.locator('.draw-spin.spinning')).toHaveCount(0);
});

test('見返しではレベルアップを出さず、今の色だけを示す', async ({ page }) => {
	await mockBoard(page);
	await page.goto('/dev/e2e/card-board?tier=prism');
	const dialog = page.getByRole('dialog');
	await expect(dialog.locator('.card[data-drawn-tier="prism"]')).toHaveCount(1);
	const box = await dialog.locator('.card').boundingBox();
	expect(box?.width ?? 0).toBeGreaterThan(200);
	await expect(dialog.getByText('レベルアップ！')).toHaveCount(0);
});
