import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundChoice, SoundSettings } from './settings';

vi.mock('$lib/oauth/session.svelte', async () => {
	const { writable } = await import('svelte/store');
	return { session: writable(undefined) };
});
vi.mock('./synth', () => ({ playEffect: vi.fn() }));

class FakeGain {
	gain = {
		value: 1,
		setValueAtTime: vi.fn(),
		linearRampToValueAtTime: vi.fn(),
	};
	connect = vi.fn();
}
const gains: FakeGain[] = [];
const sourceStart = vi.fn();
class FakeAudioContext {
	state = 'running';
	currentTime = 10;
	destination = {};
	createGain() {
		const gain = new FakeGain();
		gains.push(gain);
		return gain;
	}
	createBufferSource() {
		return { buffer: undefined, connect: vi.fn(), start: sourceStart };
	}
	decodeAudioData = async () => ({});
}

const flush = () => vi.advanceTimersByTimeAsync(0);

async function setup(settings: Partial<SoundSettings> = {}, choice: SoundChoice = 'effect') {
	const { playEffect } = await import('./synth');
	const sound = await import('./sound.svelte');
	sound.saveSoundSettings({
		enabled: true,
		volume: 0.5,
		events: { notify: choice, post: choice, react: choice, feed: choice },
		...settings,
	});
	return { ...sound, playEffect: vi.mocked(playEffect) };
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.resetModules();
	gains.length = 0;
	vi.stubGlobal('window', { AudioContext: FakeAudioContext });
	vi.stubGlobal('document', { visibilityState: 'visible' });
	// 実際のブラウザと同じく、持たれているロックは ifAvailable で取れない。
	const held = new Set<string>();
	const request = async (
		name: string,
		_options: unknown,
		run: (lock: object | null) => Promise<void>,
	) => {
		if (held.has(name)) return run(null);
		held.add(name);
		try {
			await run({});
		} finally {
			held.delete(name);
		}
	};
	vi.stubGlobal('navigator', { locks: { request } });
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

describe('playSound（UI-12）', () => {
	it('リアクションは続けて付けるたびに鳴らす', async () => {
		const { playSound, playEffect } = await setup();
		for (let i = 0; i < 5; i++) {
			playSound('react');
			await vi.advanceTimersByTimeAsync(50);
		}
		expect(playEffect).toHaveBeenCalledTimes(5);
	});

	it('AudioContext を作る前に audioSession を ambient にする', async () => {
		const audioSession = { type: 'auto' };
		vi.stubGlobal('navigator', { locks: { request: async () => {} }, audioSession });
		const { playSound, playEffect } = await setup();
		playSound('react');
		await flush();
		expect(audioSession.type).toBe('ambient');
		expect(playEffect).toHaveBeenCalledTimes(1);
	});

	it('前のリアクションの音を消してから次を鳴らし、音量は変えない', async () => {
		const { playSound } = await setup();
		for (let i = 0; i < 3; i++) {
			playSound('react');
			await flush();
		}
		expect(gains.map(({ gain }) => gain.value)).toEqual([0.5, 0.5, 0.5]);
		for (const { gain } of gains.slice(0, -1)) {
			expect(gain.linearRampToValueAtTime).toHaveBeenCalledExactlyOnceWith(0, 10.015);
		}
		expect(gains.at(-1)?.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
	});

	it.each(['notify', 'post', 'feed'] as const)(
		'%s は短い間隔の連続を1回にまとめる',
		async (event) => {
			const { playSound, playEffect } = await setup();
			playSound(event);
			await vi.advanceTimersByTimeAsync(1_000);
			playSound(event);
			await flush();
			expect(playEffect).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(3_000);
			playSound(event);
			await flush();
			expect(playEffect).toHaveBeenCalledTimes(2);
		},
	);

	it('音声の読み込み中に続けて付けた分は、最後の1回だけ鳴らす', async () => {
		let respond = (_: unknown) => {};
		vi.stubGlobal(
			'fetch',
			vi.fn(() => new Promise((resolve) => (respond = resolve))),
		);
		const { playSound } = await setup({}, 'voice');
		playSound('react');
		playSound('react');
		playSound('react');
		await flush();
		expect(sourceStart).not.toHaveBeenCalled();
		respond({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
		await flush();
		expect(sourceStart).toHaveBeenCalledTimes(1);
		playSound('react');
		await flush();
		expect(sourceStart).toHaveBeenCalledTimes(2);
	});

	it('サウンドがOFF、またはリアクションが「鳴らさない」なら続けて付けても鳴らさない', async () => {
		const off = await setup({ enabled: false });
		off.playSound('react');
		off.playSound('react');
		await flush();
		off.saveSoundSettings({
			enabled: true,
			volume: 0.5,
			events: { notify: 'effect', post: 'effect', react: 'off', feed: 'effect' },
		});
		off.playSound('react');
		off.playSound('react');
		await flush();
		expect(gains).toHaveLength(0);
	});
});
