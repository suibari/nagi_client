import { describe, expect, it } from 'vitest';
import {
	classifyError,
	fullHandle,
	isAppPasswordToken,
	MAX_REPO_BYTES,
	MoveInFlow,
	suggestHandle,
} from './flow';
import { XrpcError } from './xrpc';
import {
	ENTRYWAY,
	FakeServers,
	NAGI_EMAIL_CODE,
	NAGI_PDS,
	PLC_CODE,
	SOURCE_2FA_CODE,
	SOURCE_HANDLE,
	SOURCE_PASSWORD,
	SOURCE_PDS,
	type FakeOptions,
} from './testing/fake-servers';

const NEW_PASSWORD = 'nagi-new-password-9';

function setup(options: FakeOptions = {}, usesPrivateSpace = false) {
	const servers = new FakeServers(options);
	const flow = new MoveInFlow({
		fetch: servers.fetch,
		sleep: async () => {},
		usesPrivateSpace: () => usesPrivateSpace,
	});
	return { servers, flow };
}

async function toConfirm(flow: MoveInFlow) {
	await flow.start({ handle: `@${SOURCE_HANDLE}`, password: SOURCE_PASSWORD });
	expect(flow.snapshot.stage).toEqual({ name: 'account' });
	await flow.prepareAccount({
		handle: 'alice',
		email: 'alice@example.com',
		password: NEW_PASSWORD,
	});
	expect(flow.snapshot.stage).toEqual({ name: 'verify-email' });
	await flow.verifyEmail(NAGI_EMAIL_CODE);
	expect(flow.snapshot.stage).toEqual({ name: 'plc-code' });
	await flow.submitPlcCode(PLC_CODE);
	expect(flow.snapshot.stage).toEqual({ name: 'confirm' });
}

describe('引っ越しの手順（AUTH-16）', () => {
	it('最後まで進め、データのコピーより後に台帳へ提出する', async () => {
		const { servers, flow } = setup();
		await toConfirm(flow);
		expect(servers.plcSubmitted).toBe(false);
		expect(flow.snapshot.suggestedHandle).toBe('alice.nagi.nexus');
		expect(flow.snapshot.account).toEqual({
			handle: 'alice.nagi.nexus',
			email: 'alice@example.com',
		});
		expect(flow.snapshot.preferencesCopied).toBe(true);
		expect(servers.signedWith).toMatchObject({ rotationKeys: ['did:key:nagi-rotation'] });

		await flow.finish();
		expect(flow.snapshot.stage).toEqual({ name: 'done' });
		expect(servers.plcSubmitted && servers.destinationActive && servers.sourceDeactivated).toBe(
			true,
		);
		const order = servers.calls.map((call) => call.nsid);
		// D4: 提出の直前にリポジトリを取り直す。
		expect(order.lastIndexOf('com.atproto.repo.importRepo')).toBeLessThan(
			order.indexOf('com.atproto.identity.submitPlcOperation'),
		);
		expect(servers.imports).toBe(2);
		expect(order.indexOf('com.atproto.identity.submitPlcOperation')).toBeLessThan(
			order.indexOf('com.atproto.server.activateAccount'),
		);
		// D5: 移転元の無効化はログインに使った bsky.social へ送る。
		expect(servers.calls.find((c) => c.nsid === 'com.atproto.server.deactivateAccount')?.host).toBe(
			ENTRYWAY,
		);
	});

	it('移転元のパスワードは移転元のログイン先にだけ送り、Nagi のパスワードは Nagi のサーバーにだけ送る', async () => {
		const { servers, flow } = setup();
		await toConfirm(flow);
		await flow.finish();
		expect(servers.hostsReceiving(SOURCE_PASSWORD)).toEqual([ENTRYWAY]);
		expect(servers.hostsReceiving(NEW_PASSWORD)).toEqual([NAGI_PDS]);
		expect(servers.calls.filter((c) => c.nsid === 'com.atproto.server.createSession')).toHaveLength(
			1,
		);
	});

	it('移転元が2段階認証を求めたら、確認コードを添えてログインし直す', async () => {
		const { servers, flow } = setup({ requireSource2fa: true });
		await flow.start({ handle: SOURCE_HANDLE, password: SOURCE_PASSWORD });
		expect(flow.snapshot.stage).toEqual({ name: 'source-code' });
		await flow.submitSourceCode(SOURCE_2FA_CODE);
		expect(flow.snapshot.stage).toEqual({ name: 'account' });
		const logins = servers.calls.filter((c) => c.nsid === 'com.atproto.server.createSession');
		expect(logins.at(-1)?.body).toContain(SOURCE_2FA_CODE);
	});

	it('アプリパスワードでは始めない', async () => {
		const { servers, flow } = setup({ appPassword: 'abcd-efgh-ijkl-mnop' });
		await flow.start({ handle: SOURCE_HANDLE, password: 'abcd-efgh-ijkl-mnop' });
		expect(flow.snapshot.stage).toEqual({ name: 'start' });
		expect(flow.snapshot.error).toBe('app-password');
		expect(servers.destinationCreated).toBe(false);
	});

	it('パスワードが違えばそれを示す', async () => {
		const { flow } = setup();
		await flow.start({ handle: SOURCE_HANDLE, password: 'wrong' });
		expect(flow.snapshot.error).toBe('wrong-password');
		expect(flow.snapshot.stage).toEqual({ name: 'start' });
	});

	it.each([
		['too-large', { repoBytes: MAX_REPO_BYTES + 1 }, false],
		['already-here', { destinationActive: true }, false],
		['private-space', {}, true],
	] as const)('対象でなければ（%s）アカウントを作らずに止める', async (reason, options, space) => {
		const { servers, flow } = setup(options, space);
		await flow.start({ handle: SOURCE_HANDLE, password: SOURCE_PASSWORD });
		expect(flow.snapshot.stage).toEqual({ name: 'blocked', reason });
		expect(servers.destinationCreated).toBe(false);
	});

	it('ハンドルを引けなければ止める', async () => {
		const { flow } = setup();
		await flow.start({ handle: 'nobody.example', password: SOURCE_PASSWORD });
		expect(flow.snapshot.stage).toEqual({ name: 'blocked', reason: 'handle-not-found' });
	});

	it('コピーできなかった画像・動画を数え、ほかは移す', async () => {
		const { flow } = setup({ blobs: ['bafyok1', 'bafyok2'], brokenBlobs: ['bafygone'] });
		await toConfirm(flow);
		expect(flow.snapshot.missingBlobs).toBe(1);
	});

	it('確認コードが違えば、提出せずにやり直せる', async () => {
		const { servers, flow } = setup();
		await flow.start({ handle: SOURCE_HANDLE, password: SOURCE_PASSWORD });
		await flow.prepareAccount({ handle: 'alice', email: 'a@example.com', password: NEW_PASSWORD });
		await flow.verifyEmail('WRONG');
		expect(flow.snapshot.error).toBe('code-invalid');
		expect(flow.snapshot.stage).toEqual({ name: 'verify-email' });
		await flow.verifyEmail(NAGI_EMAIL_CODE);
		await flow.submitPlcCode('WRONG');
		expect(flow.snapshot.error).toBe('code-invalid');
		expect(flow.snapshot.stage).toEqual({ name: 'plc-code' });
		expect(servers.plcSubmitted).toBe(false);
	});

	it('最終確認で中止すると、台帳へ提出しない', async () => {
		const { servers, flow } = setup();
		await toConfirm(flow);
		expect(flow.canCancel).toBe(true);
		flow.cancel();
		expect(flow.snapshot.stage).toEqual({ name: 'cancelled' });
		expect(servers.plcSubmitted).toBe(false);
		expect(servers.sourceDeactivated).toBe(false);
	});

	it('提出の後に有効化が失敗したら、中止を出さず、失敗した段から続ける', async () => {
		const { servers, flow } = setup({ failOnce: ['com.atproto.server.activateAccount'] });
		await toConfirm(flow);
		await flow.finish();
		expect(flow.snapshot.stage).toEqual({ name: 'finishing', step: 'activate' });
		expect(flow.snapshot.error).toBe('unknown');
		expect(flow.canCancel).toBe(false);
		flow.cancel();
		expect(flow.snapshot.stage).toEqual({ name: 'finishing', step: 'activate' });

		await flow.finish();
		expect(flow.snapshot.stage).toEqual({ name: 'done' });
		const submits = servers.calls.filter(
			(c) => c.nsid === 'com.atproto.identity.submitPlcOperation',
		);
		expect(submits).toHaveLength(1);
		expect(servers.imports).toBe(2);
	});

	it('招待コードを求められたらそれを示す', async () => {
		const { flow } = setup({ inviteCodeRequired: true });
		await flow.start({ handle: SOURCE_HANDLE, password: SOURCE_PASSWORD });
		expect(flow.snapshot.server?.inviteCodeRequired).toBe(true);
		await flow.prepareAccount({ handle: 'alice', email: 'a@example.com', password: NEW_PASSWORD });
		expect(flow.snapshot.error).toBe('invite');
		await flow.prepareAccount({
			handle: 'alice',
			email: 'a@example.com',
			password: NEW_PASSWORD,
			inviteCode: 'invite-1',
		});
		expect(flow.snapshot.stage).toEqual({ name: 'verify-email' });
	});

	it('移転元のデータは移転元の PDS から読む', async () => {
		const { servers, flow } = setup();
		await toConfirm(flow);
		const reads = servers.calls.filter((c) => c.nsid.startsWith('com.atproto.sync.'));
		expect(new Set(reads.map((c) => c.host))).toEqual(new Set([SOURCE_PDS]));
	});
});

describe('補助', () => {
	it('アプリパスワードのトークンを見分ける', () => {
		const token = (scope: string) => `x.${btoa(JSON.stringify({ scope }))}.y`;
		expect(isAppPasswordToken(token('com.atproto.appPass'))).toBe(true);
		expect(isAppPasswordToken(token('com.atproto.appPassPrivileged'))).toBe(true);
		expect(isAppPasswordToken(token('com.atproto.access'))).toBe(false);
		expect(isAppPasswordToken('broken')).toBe(false);
	});

	it('ハンドルを提案し、短い名前にドメインを足す', () => {
		expect(suggestHandle('alice.bsky.social', ['.nagi.nexus'])).toBe('alice.nagi.nexus');
		expect(suggestHandle('alice.example.com', ['.nagi.nexus'])).toBe('alice.example.com');
		expect(fullHandle('@Alice', ['.nagi.nexus'])).toBe('alice.nagi.nexus');
		expect(fullHandle('alice.example.com', ['.nagi.nexus'])).toBe('alice.example.com');
	});

	it('エラーを分類する', () => {
		expect(classifyError(new XrpcError(0, 'NetworkError', ''))).toBe('network');
		expect(classifyError(new XrpcError(429, undefined, ''))).toBe('rate-limited');
		expect(classifyError(new XrpcError(400, 'HandleNotAvailable', ''))).toBe('handle-taken');
		expect(classifyError(new XrpcError(400, 'InvalidRequest', 'Password too short'))).toBe(
			'password-weak',
		);
		expect(classifyError(new Error('x'))).toBe('unknown');
	});
});
