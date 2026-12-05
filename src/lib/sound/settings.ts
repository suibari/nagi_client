export type SoundEvent = 'notify' | 'post' | 'react' | 'feed';
export type SoundChoice = 'effect' | 'voice' | 'off';

export interface SoundSettings {
	enabled: boolean;
	events: Record<SoundEvent, SoundChoice>;
	/** 0〜1 */
	volume: number;
}

export const SOUND_EVENTS: readonly SoundEvent[] = ['notify', 'post', 'react', 'feed'];
export const SOUND_STORAGE_KEY = 'nagi-sound';

export function defaultSoundSettings(): SoundSettings {
	return {
		enabled: false,
		events: { notify: 'effect', post: 'effect', react: 'effect', feed: 'effect' },
		volume: 0.5,
	};
}

const isChoice = (value: unknown): value is SoundChoice =>
	value === 'effect' || value === 'voice' || value === 'off';

/** 壊れた値や欠けた項目は既定値で補う。読めなければOFFのまま（UI-11）。 */
export function parseSoundSettings(raw: string | null): SoundSettings {
	const settings = defaultSoundSettings();
	if (!raw) return settings;
	let value: unknown;
	try {
		value = JSON.parse(raw);
	} catch {
		return settings;
	}
	if (!value || typeof value !== 'object') return settings;
	const record = value as Record<string, unknown>;
	if (record.enabled === true) settings.enabled = true;
	if (typeof record.volume === 'number' && Number.isFinite(record.volume))
		settings.volume = Math.min(1, Math.max(0, record.volume));
	const events = record.events;
	if (events && typeof events === 'object') {
		for (const event of SOUND_EVENTS) {
			const choice = (events as Record<string, unknown>)[event];
			if (isChoice(choice)) settings.events[event] = choice;
		}
	}
	return settings;
}

/**
 * そのイベントで鳴らす音。別のタブ・アプリを見ている間の通知は、
 * この端末でPushを購読していればOSの通知に任せる（UI-12）。
 */
export function soundToPlay(
	settings: SoundSettings,
	event: SoundEvent,
	context: { hidden: boolean; pushSubscribed: boolean },
): Exclude<SoundChoice, 'off'> | undefined {
	if (!settings.enabled) return undefined;
	const choice = settings.events[event];
	if (choice === 'off') return undefined;
	if (event === 'notify' && context.hidden && context.pushSubscribed) return undefined;
	return choice;
}

/** 新着の音のために、見えていない間もフィードを読み直すか（UI-07）。 */
export function wantsFeedSound(settings: SoundSettings): boolean {
	return settings.enabled && settings.events.feed !== 'off';
}
