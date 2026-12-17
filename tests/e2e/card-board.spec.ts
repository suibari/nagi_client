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
	await expect(page.getByRole('heading', { name: 'botたんのおすそわけ屋さん' })).toBeVisible();
	await expect(
		page.getByText('いらっしゃいませ。同じカードは2枚目からおあずかりします。'),
	).toBeVisible();
	await expect(page.getByRole('button', { name: /ほしいカードがボードにあります/ })).toBeVisible();
	await expect(
		page.getByRole('button', { name: /ほしい人がいるカードをおすそわけできます/ }),
	).toBeVisible();
	// 以前からの余りだけをまとめて置く（ローテーションの3枚を残した分）。
	await expect(
		page.getByRole('button', { name: '以前からの余りをまとめておすそわけ（2枚・+2 Ƶ）' }),
	).toBeVisible();
	// 人数は出さない。
	const wantedNotes = page.locator('.wanted-note');
	await expect(wantedNotes).toHaveCount(2);
	await expect(wantedNotes.first()).toHaveText(/^♥ほしい人がいます$/);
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
	await page.getByRole('button', { name: 'ほしい', exact: true }).first().click();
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
	await expect(dialog.getByText('おすそわけボードに並べました')).toBeVisible();
	await expect(dialog.getByText('お財布 43 Ƶ')).toBeVisible();
	await expect(dialog.getByRole('link', { name: 'おすそわけボードを見る →' })).toHaveAttribute(
		'href',
		'/cards?tab=board',
	);
});
