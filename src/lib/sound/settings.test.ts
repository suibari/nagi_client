import { describe, expect, it } from 'vitest';
import { defaultSoundSettings, parseSoundSettings, soundToPlay, wantsFeedSound } from './settings';

const visible = { hidden: false, pushSubscribed: false };

describe('parseSoundSettings', () => {
	it('defaults to off with every event on the sound effect', () => {
		expect(parseSoundSettings(null)).toEqual({
			enabled: false,
			events: { notify: 'effect', post: 'effect', react: 'effect', feed: 'effect' },
			volume: 0.5,
		});
	});

	it('falls back to defaults for broken values', () => {
		expect(parseSoundSettings('{')).toEqual(defaultSoundSettings());
		const parsed = parseSoundSettings(
			JSON.stringify({ enabled: 'yes', volume: 3, events: { notify: 'voice', feed: 'loud' } }),
		);
		expect(parsed.enabled).toBe(false);
		expect(parsed.volume).toBe(1);
		expect(parsed.events).toEqual({
			notify: 'voice',
			post: 'effect',
			react: 'effect',
			feed: 'effect',
		});
	});
});

describe('soundToPlay', () => {
	it('plays nothing while sound is off', () => {
		expect(soundToPlay(defaultSoundSettings(), 'notify', visible)).toBeUndefined();
	});

	it('uses the choice for each event', () => {
		const settings = defaultSoundSettings();
		settings.enabled = true;
		settings.events.notify = 'voice';
		settings.events.feed = 'off';
		expect(soundToPlay(settings, 'notify', visible)).toBe('voice');
		expect(soundToPlay(settings, 'feed', visible)).toBeUndefined();
		expect(soundToPlay(settings, 'post', visible)).toBe('effect');
	});

	it('leaves hidden notifications to the OS when push is subscribed', () => {
		const settings = { ...defaultSoundSettings(), enabled: true };
		expect(soundToPlay(settings, 'notify', { hidden: true, pushSubscribed: true })).toBeUndefined();
		expect(soundToPlay(settings, 'notify', { hidden: true, pushSubscribed: false })).toBe('effect');
		expect(soundToPlay(settings, 'notify', { hidden: false, pushSubscribed: true })).toBe('effect');
		expect(soundToPlay(settings, 'feed', { hidden: true, pushSubscribed: true })).toBe('effect');
	});
});

describe('wantsFeedSound', () => {
	it('keeps hidden feed polling off unless the feed sound is chosen', () => {
		const settings = defaultSoundSettings();
		expect(wantsFeedSound(settings)).toBe(false);
		settings.enabled = true;
		expect(wantsFeedSound(settings)).toBe(true);
		settings.events.feed = 'off';
		expect(wantsFeedSound(settings)).toBe(false);
	});
});
