import { get } from 'svelte/store';
import { session } from '$lib/oauth/session.svelte';
import { preferAmbientAudio } from './audio-session';
import {
	arrivalsToAnnounce,
	rememberAnnounced,
	unreadIncreased,
	type FeedArrival,
} from './arrivals';
import {
	defaultSoundSettings,
	parseSoundSettings,
	soundToPlay,
	SOUND_STORAGE_KEY,
	wantsFeedSound,
	type SoundChoice,
	type SoundEvent,
	type SoundSettings,
} from './settings';
import { playEffect } from './synth';

// 複数のタブで共有する、鳴らし済みの状態。タブごとに同じ音が重ならないようにする（UI-12）。
const ANNOUNCED_KEY = 'nagi-sound-announced';
const UNREAD_KEY = 'nagi-sound-unread';
/** 同じイベントを1回にまとめる間隔。リアクションには使わない。 */
const THROTTLE_MS = 3_000;
/** 前のリアクションの音を消す時間。0にすると波形が途切れてノイズになる。 */
const CUT_SECONDS = 0.015;

const state = $state<{ settings: SoundSettings }>({ settings: defaultSoundSettings() });
let loaded = false;

function storage(): Storage | undefined {
	try {
		return typeof window === 'undefined' ? undefined : window.localStorage;
	} catch {
		return undefined;
	}
}
function readItem(key: string): string | null {
	try {
		return storage()?.getItem(key) ?? null;
	} catch {
		return null;
	}
}
function writeItem(key: string, value: string) {
	try {
		storage()?.setItem(key, value);
	} catch {
		// 保存できない環境では、このページの間だけ反映する。
	}
}

export function soundSettings(): SoundSettings {
	if (!loaded && typeof window !== 'undefined') {
		loaded = true;
		state.settings = parseSoundSettings(readItem(SOUND_STORAGE_KEY));
	}
	return state.settings;
}

export function saveSoundSettings(next: SoundSettings) {
	loaded = true;
	state.settings = next;
	writeItem(SOUND_STORAGE_KEY, JSON.stringify(next));
}

export function feedSoundWanted(): boolean {
	return wantsFeedSound(soundSettings());
}

let ctx: AudioContext | undefined;
const voices = new Map<SoundEvent, Promise<AudioBuffer | undefined>>();
const lastPlayed = new Map<SoundEvent, number>();
let reactionRequest = 0;
let reactionOut: GainNode | undefined;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 再生できる AudioContext。まだ操作していないページでは作らない
 * （ブラウザが再生を止め、コンソールに警告が出るため）。
 */
async function runningContext(fromGesture = false): Promise<AudioContext | undefined> {
	if (typeof window === 'undefined') return;
	const AudioContextClass =
		window.AudioContext ??
		(window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!AudioContextClass) return;
	if (!ctx) {
		const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
			.userActivation;
		if (!fromGesture && activation && !activation.hasBeenActive) return;
		try {
			// AudioContext を作る前に、消音スイッチに従うセッションにしておく。
			preferAmbientAudio();
			ctx = new AudioContextClass();
		} catch {
			return;
		}
	}
	if (ctx.state !== 'running') {
		// 許可が無いと resume は解決しないまま残ることがあるので、待ち続けない。
		await Promise.race([ctx.resume().catch(() => undefined), sleep(300)]);
	}
	return ctx.state === 'running' ? ctx : undefined;
}

function voice(audio: AudioContext, event: SoundEvent): Promise<AudioBuffer | undefined> {
	let buffer = voices.get(event);
	if (!buffer) {
		buffer = fetch(`/sounds/bottan-${event}.mp3`)
			.then((response) => {
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				return response.arrayBuffer();
			})
			.then((data) => audio.decodeAudioData(data))
			.catch(() => {
				voices.delete(event);
				return undefined;
			});
		voices.set(event, buffer);
	}
	return buffer;
}

function fadeOut(audio: AudioContext, out: GainNode) {
	const now = audio.currentTime;
	out.gain.setValueAtTime(out.gain.value, now);
	out.gain.linearRampToValueAtTime(0, now + CUT_SECONDS);
}

async function render(event: SoundEvent, choice: Exclude<SoundChoice, 'off'>, volume: number) {
	const request = event === 'react' ? ++reactionRequest : undefined;
	const audio = await runningContext();
	if (!audio) return;
	const buffer = choice === 'voice' ? await voice(audio, event) : undefined;
	if (choice === 'voice' && !buffer) return;
	// 再生の許可や音声の読み込みを待つ間に押された分が、待ち終わりに一斉に鳴るのを防ぐ。
	if (request !== undefined && request !== reactionRequest) return;
	const out = audio.createGain();
	out.gain.value = volume;
	out.connect(audio.destination);
	if (event === 'react') {
		if (reactionOut) fadeOut(audio, reactionOut);
		reactionOut = out;
	}
	if (!buffer) {
		playEffect(audio, out, event);
		return;
	}
	const source = audio.createBufferSource();
	source.buffer = buffer;
	source.connect(out);
	source.start();
}

/** イベントごとのロックを取れたタブだけが鳴らし、数秒持つことで連続もまとめる。 */
async function once(event: SoundEvent, run: () => Promise<void>) {
	const locks = (navigator as Navigator & { locks?: LockManager }).locks;
	if (locks?.request) {
		await locks.request(`nagi-sound-${event}`, { ifAvailable: true }, async (lock) => {
			if (!lock) return;
			await run();
			await sleep(THROTTLE_MS);
		});
		return;
	}
	const now = Date.now();
	if (now - (lastPlayed.get(event) ?? 0) < THROTTLE_MS) return;
	lastPlayed.set(event, now);
	await run();
}

async function pushSubscribed(): Promise<boolean> {
	try {
		if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
		const registration = await navigator.serviceWorker?.getRegistration();
		return Boolean(await registration?.pushManager?.getSubscription());
	} catch {
		return false;
	}
}

/** UI-12。条件を満たさなければ何もしない。 */
export function playSound(event: SoundEvent) {
	if (typeof document === 'undefined') return;
	const settings = soundSettings();
	if (!settings.enabled || settings.events[event] === 'off') return;
	void (async () => {
		const hidden = document.visibilityState !== 'visible';
		const push = event === 'notify' && hidden ? await pushSubscribed() : false;
		const choice = soundToPlay(settings, event, { hidden, pushSubscribed: push });
		if (!choice) return;
		// リアクションは押したタブでしか起きないので、タブをまたぐまとめも要らない。
		if (event === 'react') await render(event, choice, settings.volume);
		else await once(event, () => render(event, choice, settings.volume));
	})().catch(() => undefined);
}

/** 設定画面で選び直したときの試聴。設定のON/OFFやまとめは見ない。 */
export function previewSound(event: SoundEvent, choice: SoundChoice, volume: number) {
	if (choice === 'off') return;
	void render(event, choice, volume).catch(() => undefined);
}

function readAnnounced(): string[] {
	try {
		const value: unknown = JSON.parse(readItem(ANNOUNCED_KEY) ?? '[]');
		return Array.isArray(value) ? value.filter((uri) => typeof uri === 'string') : [];
	} catch {
		return [];
	}
}

/** 自動の読み直しで届いた投稿に、他の人の未通知の投稿があれば新着の音を鳴らす。 */
export function announceArrivals(arrivals: FeedArrival[] | undefined) {
	if (!arrivals?.length || !feedSoundWanted()) return;
	const announced = readAnnounced();
	const uris = arrivalsToAnnounce(arrivals, get(session)?.did, announced);
	if (!uris.length) return;
	writeItem(ANNOUNCED_KEY, JSON.stringify(rememberAnnounced(announced, uris)));
	playSound('feed');
}

/**
 * 未読数を取得するたびに呼ぶ。`previous` はこのタブで直前に取得した件数で、
 * セッションを切り替えた直後の最初の取得では undefined にする（起動時に鳴らさない）。
 */
export function announceUnread(did: string, count: number, previous: number | undefined) {
	if (!soundSettings().enabled) return;
	const key = `${UNREAD_KEY}:${did}`;
	const stored = Number(readItem(key));
	const shared = readItem(key) !== null && Number.isFinite(stored) ? stored : undefined;
	writeItem(key, String(count));
	if (unreadIncreased(count, previous, shared)) playSound('notify');
}

/** 最初の操作で再生を許可させ、別のタブでの設定変更を取り込む。 */
export function startSound(): () => void {
	if (typeof window === 'undefined') return () => {};
	const unlock = () => {
		if (soundSettings().enabled) void runningContext(true);
	};
	const onStorage = (event: StorageEvent) => {
		if (event.key === SOUND_STORAGE_KEY) state.settings = parseSoundSettings(event.newValue);
	};
	window.addEventListener('pointerdown', unlock, true);
	window.addEventListener('keydown', unlock, true);
	window.addEventListener('storage', onStorage);
	return () => {
		window.removeEventListener('pointerdown', unlock, true);
		window.removeEventListener('keydown', unlock, true);
		window.removeEventListener('storage', onStorage);
	};
}
