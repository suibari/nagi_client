import { expect, test, type Page } from '@playwright/test';
import {
	AFTER_HATSUNAGI,
	AFTER_WRAPPED,
	BEFORE_WRAPPED,
	OPERATOR,
	OTHER,
	WRITE_METHODS,
	mockAppView,
	type Call,
} from './fixtures/season-preview';

// SEASON-28: 運営者の公開前プレビュー。切り替えはサーバーの preview: true だけで決め、何も書かない。
const BANNER = '公開前のプレビューです。シェアや保存はできません。';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
});

async function openAs(page: Page, viewer: string | undefined, link: string, now: Date) {
	await page.clock.setFixedTime(now);
	const calls = await mockAppView(page, { now, viewer });
	if (!viewer) {
		await page.goto(link);
		return calls;
	}
	await page.goto(`/dev/e2e/season-preview?did=${encodeURIComponent(viewer)}`);
	const anchor = page.locator(`a[href="${link}"]`);
	await expect(anchor).toBeVisible({ timeout: 20_000 });
	await anchor.click();
	return calls;
}

const writes = (calls: Call[]) =>
	calls.filter((c) => WRITE_METHODS.test(c.method)).map((c) => c.method);
const reads = (calls: Call[], method: string) =>
	calls.filter((c) => c.method === `com.suibari.nagi.${method}`);

test.describe('ふりかえり', () => {
	test('運営者は公開前にプレビューを見られ、シェアも既読も送らない', async ({ page }) => {
		const calls = await openAs(page, OPERATOR, '/diary?tab=wrapped&preview=1', BEFORE_WRAPPED);
		await expect(page.getByText(BANNER)).toBeVisible();
		await expect(page.getByText('よくいた時間帯')).toBeVisible();
		expect(reads(calls, 'getWrapped').at(-1)?.search.get('preview')).toBe('1');
		await expect(page.getByRole('button', { name: 'シェアする' })).toHaveCount(0);
		await expect(page.getByText('このふりかえりは、あなただけが見られます。')).toHaveCount(0);
		// タブ一覧には入口を足さない。
		await expect(page.getByRole('tab', { name: 'ふりかえり' })).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(writes(calls)).toEqual([]);
	});

	test('運営者以外は公開前に preview=1 を付けても中身もバナーも出ない', async ({ page }) => {
		const calls = await openAs(page, OTHER, '/diary?tab=wrapped&preview=1', BEFORE_WRAPPED);
		await expect(page.getByText('ふりかえりを読み込めませんでした')).toBeVisible();
		await expect(page.getByText(BANNER)).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'シェアする' })).toHaveCount(0);
		expect(writes(calls)).toEqual([]);
	});

	test('preview なしでは公開前のタブを開かない（現行どおり）', async ({ page }) => {
		const calls = await openAs(page, OPERATOR, '/diary?tab=wrapped', BEFORE_WRAPPED);
		await expect(page.getByRole('tab', { name: '月間アクティビティ' })).toHaveAttribute(
			'aria-selected',
			'true',
		);
		await expect(page.getByText(BANNER)).toHaveCount(0);
		expect(reads(calls, 'getWrapped')).toEqual([]);
	});

	test('公開後は preview=1 でも通常の表示になり、既読を送る', async ({ page }) => {
		const calls = await openAs(page, OPERATOR, '/diary?tab=wrapped&preview=1', AFTER_WRAPPED);
		await expect(page.getByRole('button', { name: 'シェアする' })).toBeVisible();
		await expect(page.getByRole('tab', { name: 'ふりかえり' })).toBeVisible();
		await expect(page.getByText(BANNER)).toHaveCount(0);
		await expect.poll(() => writes(calls)).toContain('com.suibari.nagi.putPreferences');
	});

	test('ゲストは現行どおりログインへ回す', async ({ page }) => {
		const calls = await openAs(page, undefined, '/diary?tab=wrapped&preview=1', BEFORE_WRAPPED);
		await expect(page).toHaveURL(/\/login/);
		expect(reads(calls, 'getWrapped')).toEqual([]);
	});
});

test.describe('初凪', () => {
	test('運営者は2027年の見本の紐を見て、手元だけで引く演出を再生できる', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const calls = await openAs(page, OPERATOR, '/hatsunagi?preview=1', BEFORE_WRAPPED);
		await expect(page.getByText(BANNER)).toBeVisible();
		const board = reads(calls, 'getOmikujiBoard').at(-1);
		expect(board?.search.get('preview')).toBe('1');
		expect(board?.search.get('year')).toBe('2027');
		await expect(page.getByText('1月1日 0:00 から、おみくじを引けます。')).toHaveCount(0);
		await expect(page.getByRole('button', { name: '見本のおみくじ' })).toHaveCount(12);

		await page.getByRole('button', { name: 'おみくじを引く' }).click();
		await expect(page.getByRole('article', { name: '合成大吉' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'ここに結ぶ' })).toHaveCount(0);
		await expect(page.locator('.rope-board .slot.empty')).toHaveCount(0);

		await page.getByRole('button', { name: '見本のおみくじ' }).first().click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('article', { name: '合成中吉' })).toBeVisible();
		await expect(dialog.getByRole('button', { name: /シェア|コピー/ })).toHaveCount(0);
		await page.waitForTimeout(500);
		expect(reads(calls, 'getOmikuji')).toEqual([]);
		expect(writes(calls)).toEqual([]);
	});

	test('運営者以外は preview=1 でも開始前の案内のまま', async ({ page }) => {
		const calls = await openAs(page, OTHER, '/hatsunagi?preview=1', BEFORE_WRAPPED);
		await expect(page.getByText('1月1日 0:00 から、おみくじを引けます。')).toBeVisible();
		await expect.poll(() => reads(calls, 'getOmikujiBoard').length).toBe(1);
		await page.waitForTimeout(300);
		await expect(page.getByText(BANNER)).toHaveCount(0);
		await expect(page.getByRole('alert')).toHaveCount(0);
		await expect(page.getByRole('button', { name: '見本のおみくじ' })).toHaveCount(0);
		expect(writes(calls)).toEqual([]);
	});

	test('ゲストは preview を頼まず、開始前の案内のまま', async ({ page }) => {
		const calls = await openAs(page, undefined, '/hatsunagi?preview=1', BEFORE_WRAPPED);
		await expect(page.getByText('1月1日 0:00 から、おみくじを引けます。')).toBeVisible();
		await page.waitForTimeout(300);
		expect(reads(calls, 'getOmikujiBoard')).toEqual([]);
		await expect(page.getByText(BANNER)).toHaveCount(0);
	});

	test('公開後は preview=1 でも頼まず、通常の紐を出す', async ({ page }) => {
		const calls = await openAs(page, OPERATOR, '/hatsunagi?preview=1', AFTER_HATSUNAGI);
		await expect(page.getByRole('button', { name: 'おみくじを引く' })).toBeVisible();
		await expect(page.getByText(BANNER)).toHaveCount(0);
		expect(reads(calls, 'getOmikujiBoard').every((c) => !c.search.has('preview'))).toBe(true);
		await expect.poll(() => writes(calls)).toContain('com.suibari.nagi.putPreferences');
	});
});
