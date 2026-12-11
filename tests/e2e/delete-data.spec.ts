import { expect, test, type Page } from '@playwright/test';

const DID = 'did:plc:delete-data-viewer';
const SPACE = `at:space/${DID}/com.suibari.nagi.private/self`;

// PROFILE-10: space にデータがありうるのに権限が無ければ、何も消さずに再認可を示す。
async function open(page: Page, status: Record<string, unknown>, scope = 'atproto') {
	const calls: string[] = [];
	await page.addInitScript(() => localStorage.setItem('nagi-locale', 'ja'));
	await page.route('**/xrpc/**', async (route) => {
		const method = new URL(route.request().url()).pathname.split('/').pop() ?? '';
		calls.push(method);
		if (method === 'com.suibari.nagi.getPrivateSpaceStatus') return route.fulfill({ json: status });
		if (method === 'com.atproto.repo.listRecords') return route.fulfill({ json: { records: [] } });
		return route.fulfill({ json: {} });
	});
	await page.goto(`/dev/e2e/delete-data?scope=${encodeURIComponent(scope)}`);
	await expect(page.getByRole('button', { name: '全データを削除する' })).toBeVisible({
		timeout: 20_000,
	});
	return calls;
}

async function confirm(page: Page) {
	await page
		.getByRole('textbox', { name: '続行するには、次の文字を入力してください。' })
		.fill('Nagiの全データを削除');
	await page.getByRole('button', { name: '全データを削除する' }).click();
	await expect(page.getByRole('dialog')).toBeVisible();
	await page.getByRole('button', { name: '完全に削除する' }).click();
}

test('asks for permission and deletes nothing when the space cannot be deleted', async ({
	page,
}) => {
	const calls = await open(page, { enabled: true, storage: 'appview', space: SPACE });
	await expect(page.getByText('「データの保存先」で自分のPDSへ移したデータ')).toBeVisible();
	await confirm(page);
	await expect(page.getByText('まだ何も削除していません。')).toBeVisible();
	await expect(page.getByRole('button', { name: '許可を更新' })).toBeVisible();
	expect(calls).not.toContain('com.suibari.nagi.deleteAccountData');
	for (const destructive of [
		'com.atproto.repo.deleteRecord',
		'com.atproto.space.listRecords',
		'com.atproto.space.applyWrites',
	])
		expect(calls).not.toContain(destructive);
});

test('deletes without touching the space when there is no storage record', async ({ page }) => {
	const calls = await open(page, { enabled: true, storage: 'appview' });
	await confirm(page);
	await expect.poll(() => calls).toContain('com.suibari.nagi.deleteAccountData');
	expect(calls.some((call) => call.startsWith('com.atproto.space.'))).toBe(false);
	await expect(page.getByText('まだ何も削除していません。')).toHaveCount(0);
});
