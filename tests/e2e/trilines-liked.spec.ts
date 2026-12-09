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

test('TriLinesAtで♡が付いた3行日記だけに、リアクションの横へ日記へのリンクのラベルを出す', async ({
	page,
}) => {
	await mockAppView(page);
	await page.goto('/dev/e2e/trilines-liked');

	const ownLabel = page.getByTestId('own-liked').locator('.trilines-liked-label');
	await expect(ownLabel).toBeVisible();
	await expect(ownLabel).toHaveText('TriLinesAtより');
	await expect(ownLabel).toHaveAttribute('target', '_blank');
	await expect(ownLabel).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com/entry/did:plc:playwright-trilines-viewer/own-liked?did=did%3Aplc%3Aplaywright-trilines-viewer',
	);
	// リアクションと同じ並びの末尾に置く。
	await expect(
		page.getByTestId('own-liked').locator('.reactions > :last-child.trilines-liked-label'),
	).toHaveCount(1);
	await expect(page.getByTestId('own-liked').locator('.reaction-emoji')).toHaveCount(2);

	// 他人の日記でも、リアクションが無くてもラベルだけを出す。
	const otherLabel = page.getByTestId('other-liked').locator('.trilines-liked-label');
	await expect(otherLabel).toBeVisible();
	await expect(page.getByTestId('other-liked').locator('.reaction-emoji')).toHaveCount(0);
	// 数は出さない。
	await expect(otherLabel).not.toContainText(/\d/);
	// 他人の日記でも、付けるのは閲覧者の DID。
	await expect(otherLabel).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com/entry/did:plc:playwright-trilines-other/other-liked?did=did%3Aplc%3Aplaywright-trilines-viewer',
	);

	await expect(page.getByTestId('not-liked').locator('.trilines-liked-label')).toHaveCount(0);
	await expect(page.getByTestId('not-liked').locator('.reaction-emoji')).toHaveCount(2);
	await expect(page.getByTestId('legacy').locator('.trilines-liked-label')).toHaveCount(0);
	await expect(page.getByTestId('legacy').locator('.reactions')).toHaveCount(0);
});

test('ログインしていない閲覧者にも♡のラベルを出す', async ({ page }) => {
	await mockAppView(page);
	await page.goto('/dev/e2e/trilines-liked?guest=1');
	const label = page.getByTestId('other-liked').locator('.trilines-liked-label');
	await expect(label).toBeVisible();
	// 閲覧者の DID が分からないので、ヒントなしの通常リンクにする。
	await expect(label).toHaveAttribute(
		'href',
		'https://trilinesat.suibari.com/entry/did:plc:playwright-trilines-other/other-liked',
	);
});
