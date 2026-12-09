import { expect, test, type Page } from '@playwright/test';

const viewerDid = 'did:plc:playwright-trilines-viewer';

async function mockAppView(page: Page) {
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	// レイアウトが読む周辺データは、この表示検証では空レスポンスで固定する。
	await page.route('**/xrpc/**', (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop();
		let body: Record<string, unknown> = {
			cards: [],
			items: [],
			folders: [],
			uris: [],
			actors: [],
			count: 0,
		};
		if (method === 'com.atproto.repo.getRecord') {
			body = {
				uri: `at://${viewerDid}/com.suibari.nagi.profile/self`,
				cid: 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi',
				value: { $type: 'com.suibari.nagi.profile', displayName: 'すいばり', description: '' },
			};
		} else if (method === 'com.suibari.nagi.getProfile') {
			body = {
				profile: { did: viewerDid, handle: 'viewer.nagi.example' },
				feed: { items: [], hasMore: false },
			};
		} else if (method === 'com.suibari.nagi.getDrafts') {
			body = { drafts: [] };
		}
		return route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify(body),
		});
	});
}

const favicon = '.reaction-trilines';
const heartGroup = (page: Page, id: string) =>
	page.getByTestId(id).locator('.reaction-group').filter({ hasText: '❤️' });

test('TriLinesAtの♡は、Nagiの❤️のリアクションに溶け込み、アバターの位置にTriLinesAtのアイコンを出す', async ({
	page,
}) => {
	await mockAppView(page);
	await page.goto('/dev/e2e/trilines-liked');

	// Nagiの❤️がある本人の日記：同じ❤️の並びに、アイコンとリアクションした人のアバターを出す。
	const own = heartGroup(page, 'own-liked');
	await expect(own).toHaveCount(1);
	await expect(page.getByTestId('own-liked').locator('.reaction-emoji')).toHaveCount(2);
	const ownIcon = own.locator(favicon);
	await expect(ownIcon).toBeVisible();
	await expect(ownIcon).toHaveAttribute('target', '_blank');
	await expect(ownIcon).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com/entry/did:plc:playwright-trilines-viewer/own-liked?did=did%3Aplc%3Aplaywright-trilines-viewer',
	);
	await expect(ownIcon).toHaveAttribute(
		'aria-label',
		'TriLinesAtで♡が付いています。TriLinesAtで日記を開きます',
	);
	await expect(own.locator('.reaction-actors > :first-child')).toHaveClass(/reaction-trilines/);
	await expect(own.getByTitle('なかま')).toBeVisible();

	// Nagiの❤️が無い他人の日記：末尾に❤️の並びを足し、アイコンだけを出す。個人のアバターは出さない。
	const other = heartGroup(page, 'other-liked');
	await expect(other).toHaveCount(1);
	await expect(page.getByTestId('other-liked').locator('.reaction-group').last()).toContainText(
		'❤️',
	);
	await expect(other.locator('.reaction-emoji')).toHaveAttribute('aria-pressed', 'false');
	await expect(other.locator(favicon)).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com/entry/did:plc:playwright-trilines-other/other-liked?did=did%3Aplc%3Aplaywright-trilines-viewer',
	);
	await expect(other.locator('.reaction-actors > *')).toHaveCount(1);
	// 数は出さない。
	await expect(other).not.toContainText(/\d/);

	// ♡が無い日記・旧AppViewではアイコンを出さない。
	await expect(page.getByTestId('not-liked').locator(favicon)).toHaveCount(0);
	await expect(heartGroup(page, 'not-liked')).toHaveCount(1);
	await expect(page.getByTestId('legacy').locator(favicon)).toHaveCount(0);
	await expect(page.getByTestId('legacy').locator('.reactions')).toHaveCount(0);
});

test('Nagi側で❤️を押すと、通常の❤️のリアクションとして付き、アイコンは同じ並びに残る', async ({
	page,
}) => {
	await page.goto('/dev/e2e/trilines-liked');
	const other = heartGroup(page, 'other-liked');
	await expect(other.locator(favicon)).toBeVisible();
	// 保存先の確認と送信は保留にして、押した直後の表示だけを確かめる。
	await page.route('**/*', () => new Promise(() => {}));
	await other.locator('.reaction-emoji').click();
	await expect(other.locator('.reaction-emoji')).toHaveAttribute('aria-pressed', 'true');
	await expect(heartGroup(page, 'other-liked')).toHaveCount(1);
	await expect(other.locator(favicon)).toBeVisible();
});

test('ログインしていない閲覧者にもアイコンを出し、リンクに閲覧者のDIDを付けない', async ({
	page,
}) => {
	await mockAppView(page);
	await page.goto('/dev/e2e/trilines-liked?guest=1');
	const icon = heartGroup(page, 'other-liked').locator(favicon);
	await expect(icon).toBeVisible();
	await expect(icon).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com/entry/did:plc:playwright-trilines-other/other-liked',
	);
	// 他人に対しては、本人の投稿でもリアクションした人のアバターを出さない。
	await expect(heartGroup(page, 'own-liked').locator('.reaction-actors > *')).toHaveCount(1);
});
