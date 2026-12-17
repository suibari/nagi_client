import { expect, test, type Page } from '@playwright/test';
import {
	FakeServers,
	NAGI_EMAIL_CODE,
	PLC_CODE,
	SOURCE_HANDLE,
	SOURCE_PASSWORD,
	type FakeOptions,
} from '../../src/lib/account-move/testing/fake-servers';

// AUTH-16。移転元・台帳・Nagi のサーバーはすべて偽物に向ける。
const SHOTS = process.env.MOVE_IN_SCREENSHOTS;
const HOSTS = [
	'https://plc.directory/**',
	'https://bsky.social/**',
	'https://*.host.bsky.network/**',
	'https://pds.nagi.nexus/**',
	'https://public.api.bsky.app/**',
];

async function setup(page: Page, options: FakeOptions = {}, locale = 'ja') {
	const servers = new FakeServers(options);
	let gate: Promise<void> | undefined;
	let release = () => {};
	const holdUploads = () => {
		gate = new Promise((resolve) => (release = resolve));
	};
	await page.addInitScript((value) => localStorage.setItem('nagi-locale', value), locale);
	// Nagi の AppView など、この画面に関係しない呼び出しは空で返す。
	await page.route('**/xrpc/**', (route) => route.fulfill({ json: {} }));
	for (const host of HOSTS)
		await page.route(host, async (route) => {
			const request = route.request();
			if (gate && request.url().includes('com.atproto.repo.uploadBlob')) await gate;
			const buffer = request.postDataBuffer();
			const contentType = request.headers()['content-type'] ?? '';
			const response = await servers.fetch(request.url(), {
				method: request.method(),
				headers: request.headers(),
				body: buffer ? (contentType.includes('json') ? buffer.toString() : buffer) : undefined,
			} as RequestInit);
			await route.fulfill({
				status: response.status,
				headers: Object.fromEntries(response.headers),
				body: Buffer.from(await response.arrayBuffer()),
			});
		});
	return { servers, holdUploads, release: () => release() };
}

async function shot(page: Page, name: string) {
	if (!SHOTS) return;
	const width = page.viewportSize()?.width ?? 0;
	await page.screenshot({
		path: `screenshots/move-in/${width < 768 ? 'mobile' : 'pc'}-${name}.png`,
		fullPage: true,
	});
}

async function signIn(page: Page) {
	await page.goto('/move-in');
	await expect(page.getByRole('heading', { name: 'Nagiのサーバーへの引っ越し' })).toBeVisible({
		timeout: 20_000,
	});
	await shot(page, '01-start');
	await page.getByLabel('今のハンドル').fill(SOURCE_HANDLE);
	await page.getByLabel('今のサーバーのパスワード').fill(SOURCE_PASSWORD);
	await page.getByRole('button', { name: '今のサーバーにログイン' }).click();
}

async function toConfirm(page: Page, hooks?: { holdUploads: () => void; release: () => void }) {
	await signIn(page);
	await expect(page.getByRole('heading', { name: 'Nagiのサーバーのアカウント' })).toBeVisible();
	await expect(page.getByLabel('新しいハンドル')).toHaveValue('alice.nagi.nexus');
	await page.getByLabel('メールアドレス').fill('alice@example.com');
	await page.getByLabel('Nagiのサーバーのパスワード').fill('nagi-new-password-9');
	await shot(page, '02-account');
	await page.getByRole('button', { name: 'アカウントを準備する' }).click();
	await expect(page.getByRole('heading', { name: 'メールを確認してください' })).toBeVisible();
	await shot(page, '03-verify-email');
	hooks?.holdUploads();
	await page.getByLabel('確認コード').fill(NAGI_EMAIL_CODE);
	await page.getByRole('button', { name: '続ける' }).click();
	if (hooks) {
		await expect(page.getByRole('heading', { name: 'データをコピーしています' })).toBeVisible();
		await expect(page.getByRole('listitem').filter({ hasText: '画像・動画' })).toContainText(
			/\d \/ 3/,
		);
		await shot(page, '04-copying');
		hooks.release();
	}
	await expect(page.getByRole('heading', { name: '今のサーバーからの確認コード' })).toBeVisible();
	await shot(page, '05-plc-code');
	await page.getByLabel('確認コード').fill(PLC_CODE);
	await page.getByRole('button', { name: '続ける' }).click();
	await expect(page.getByRole('heading', { name: '最後の確認' })).toBeVisible();
}

for (const viewport of [
	{ name: 'PC', size: { width: 1280, height: 900 } },
	{ name: 'スマホ幅', size: { width: 390, height: 844 } },
])
	test(`最後まで引っ越せる（${viewport.name}）`, async ({ page }) => {
		await page.setViewportSize(viewport.size);
		const { servers, ...hooks } = await setup(page, {
			blobs: ['bafyok1', 'bafyok2'],
			brokenBlobs: ['bafygone'],
		});
		await toConfirm(page, hooks);
		await expect(
			page.getByText('ハンドルは @alice.bsky.social から @alice.nagi.nexus に変わります。'),
		).toBeVisible();
		await expect(
			page.getByText('コピーできなかった画像・動画が1件あります。', { exact: false }),
		).toBeVisible();
		await shot(page, '06-confirm');
		await page.getByRole('button', { name: '引っ越す' }).click();
		await expect(page.getByRole('heading', { name: '引っ越しが終わりました' })).toBeVisible();
		await shot(page, '08-done');
		expect(servers.plcSubmitted && servers.destinationActive && servers.sourceDeactivated).toBe(
			true,
		);
		// 移転元のパスワードは bsky.social にだけ送る。
		expect(servers.hostsReceiving(SOURCE_PASSWORD)).toEqual(['https://bsky.social']);
		const stored = await page.evaluate(() =>
			JSON.stringify({ ...localStorage, ...sessionStorage }),
		);
		expect(stored).not.toContain(SOURCE_PASSWORD);
		expect(stored).not.toContain('nagi-new-password-9');
	});

test('最終確認で中止すると、台帳へ提出しない', async ({ page }) => {
	const { servers } = await setup(page);
	await toConfirm(page);
	await page.getByRole('button', { name: '中止する' }).click();
	await expect(page.getByRole('heading', { name: '引っ越しを中止しました' })).toBeVisible();
	expect(servers.calls.some((c) => c.nsid === 'com.atproto.identity.submitPlcOperation')).toBe(
		false,
	);
	expect(servers.sourceDeactivated).toBe(false);
});

test('提出後に止まったら、中止を出さずに続きから再試行できる', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 900 });
	const { servers } = await setup(page, { failOnce: ['com.atproto.server.activateAccount'] });
	await toConfirm(page);
	await page.getByRole('button', { name: '引っ越す' }).click();
	await expect(page.getByRole('button', { name: '続きから再試行' })).toBeVisible();
	await expect(page.getByRole('button', { name: '中止する' })).toHaveCount(0);
	await shot(page, '07-finish-failed');
	await page.getByRole('button', { name: '続きから再試行' }).click();
	await expect(page.getByRole('heading', { name: '引っ越しが終わりました' })).toBeVisible();
	expect(
		servers.calls.filter((c) => c.nsid === 'com.atproto.identity.submitPlcOperation'),
	).toHaveLength(1);
});

test('アプリパスワードでは始めない', async ({ page }) => {
	const { servers } = await setup(page, { appPassword: 'abcd-efgh-ijkl-mnop' });
	await page.goto('/move-in');
	await page.getByLabel('今のハンドル').fill(SOURCE_HANDLE);
	await page.getByLabel('今のサーバーのパスワード').fill('abcd-efgh-ijkl-mnop');
	await page.getByRole('button', { name: '今のサーバーにログイン' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		'アプリパスワードでは引っ越せません。ふだんログインするときのパスワードを入力してください。',
	);
	await expect(page.getByLabel('今のサーバーのパスワード')).toHaveValue('');
	expect(servers.destinationCreated).toBe(false);
});

test('英語でも始められる', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await setup(page, {}, 'en');
	await page.goto('/move-in');
	await expect(page.getByRole('heading', { name: 'Move to Nagi’s server' })).toBeVisible({
		timeout: 20_000,
	});
	await expect(page.getByRole('button', { name: 'Sign in to your current server' })).toBeVisible();
	await shot(page, '09-start-en');
});

test('ログイン画面に控えめな入口があり、引っ越しの画面では解析を読み込まない', async ({ page }) => {
	await setup(page);
	await page.goto('/login');
	const link = page.getByRole('link', {
		name: 'ほかのサーバーのアカウントを、Nagiのサーバーへ引っ越す',
	});
	await expect(link).toBeVisible({ timeout: 20_000 });
	await expect(link).toHaveAttribute('data-sveltekit-reload', '');
	await link.click();
	await expect(page).toHaveURL(/\/move-in$/);
	await expect(page.getByRole('heading', { name: 'Nagiのサーバーへの引っ越し' })).toBeVisible();
	const scripts = await page.evaluate(() =>
		[...document.scripts].map((script) => script.src).filter(Boolean),
	);
	expect(scripts.filter((src) => /vercel|umami/.test(src))).toEqual([]);
});
