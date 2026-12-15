import { expect, test, type Page } from '@playwright/test';

/** 実際の Web Audio で鳴らし、鳴らした回数と出力の最大振幅を記録する。 */
async function open(page: Page, settings: object) {
	await page.addInitScript((value) => {
		localStorage.setItem('nagi-locale', 'ja');
		localStorage.setItem('nagi-sound', JSON.stringify(value));
		const probe = { starts: 0, peak: 0 };
		Object.assign(window, { soundProbe: probe });
		const start = OscillatorNode.prototype.start;
		OscillatorNode.prototype.start = function (when) {
			probe.starts++;
			start.call(this, when);
		};
		const analysers = new WeakMap<BaseAudioContext, AnalyserNode>();
		const connect = AudioNode.prototype.connect as (target: AudioNode) => AudioNode;
		AudioNode.prototype.connect = function (this: AudioNode, target: AudioNode) {
			if (target instanceof AudioDestinationNode) {
				let analyser = analysers.get(this.context);
				if (!analyser) {
					analyser = this.context.createAnalyser();
					analyser.fftSize = 32768;
					analysers.set(this.context, analyser);
					const samples = new Float32Array(analyser.fftSize);
					const node = analyser;
					setInterval(() => {
						node.getFloatTimeDomainData(samples);
						for (const sample of samples) probe.peak = Math.max(probe.peak, Math.abs(sample));
					}, 200);
				}
				connect.call(this, analyser);
			}
			return connect.call(this, target);
		} as typeof AudioNode.prototype.connect;
	}, settings);
	await page.route('**/api/emoji-asset/**', (route) =>
		route.fulfill({
			contentType: 'image/svg+xml',
			body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
		}),
	);
	// 書き込みが失敗するとリアクションが元へ戻るので、成功した応答を返す。
	await page.route('**/xrpc/**', (route) =>
		route.fulfill({
			json: {
				uri: 'at://did:plc:report-viewer/com.suibari.nagi.reaction/3abc',
				cid: 'bafyreidnq5e4j7qaw5l4dpa4g5vjt4y5dpjywqrnit23nkrnnjwf5f24xi',
				storage: 'appview',
				drafts: [],
			},
		}),
	);
	await page.goto('/dev/e2e/report');
}
const probe = (page: Page) =>
	page.evaluate(
		() => (window as unknown as { soundProbe: { starts: number; peak: number } }).soundProbe,
	);
const button = (page: Page, emoji: RegExp) =>
	page.getByTestId('other-post').getByRole('button', { name: emoji });

const settings = (react: string, enabled = true) => ({
	enabled,
	volume: 1,
	events: { notify: 'effect', post: 'effect', react, feed: 'effect' },
});
// リアクションの効果音1回は、2つの発振器でできている（synth.ts）。
const PER_SOUND = 2;

test('リアクションを続けて付けるたびに音が鳴り、重なって割れない（UI-12）', async ({ page }) => {
	await open(page, settings('effect'));
	const party = button(page, /🎉/);
	await party.click();
	await expect.poll(async () => (await probe(page)).starts).toBe(PER_SOUND);

	// 別の絵文字を続けて付ける。クールタイム（3秒）を待たずに鳴る。
	await button(page, /neko/).click();
	await expect.poll(async () => (await probe(page)).starts).toBe(PER_SOUND * 2);

	// 外したときは鳴らない。
	await party.click();
	await expect(party).toHaveAttribute('aria-pressed', 'false');
	expect((await probe(page)).starts).toBe(PER_SOUND * 2);

	// 付け外しを間を置かずに繰り返しても、付けた5回はすべて鳴る。
	for (let i = 0; i < 9; i++) await party.click({ delay: 0 });
	await expect(party).toHaveAttribute('aria-pressed', 'true');
	await expect.poll(async () => (await probe(page)).starts).toBe(PER_SOUND * 7);

	await page.waitForTimeout(400);
	const { peak } = await probe(page);
	expect(peak).toBeGreaterThan(0.1);
	expect(peak).toBeLessThan(1);
});

for (const [name, value] of [
	['サウンドがOFF', settings('effect', false)],
	['リアクションが「鳴らさない」', settings('off')],
] as const) {
	test(`${name}なら、続けて付けても鳴らない（UI-11）`, async ({ page }) => {
		await open(page, value);
		await button(page, /🎉/).click();
		await button(page, /neko/).click();
		await expect(button(page, /neko/)).toHaveAttribute('aria-pressed', 'true');
		await page.waitForTimeout(400);
		expect((await probe(page)).starts).toBe(0);
	});
}
