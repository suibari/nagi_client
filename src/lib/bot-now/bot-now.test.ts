import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { clearLocalePreference, setLocalePreference } from '$lib/i18n/i18n.svelte';
import BotNowContent from './BotNowContent.svelte';
import { botNowStatusLabel } from './status';

afterEach(() => clearLocalePreference());

const sprite = {
	id: 2,
	status: 'Study',
	image: 'data:image/png;base64,iVBORw0KGgo=',
	width: 128,
	height: 128,
	updatedAt: '2026-12-08T08:40:08.633Z',
};

describe('botNowStatusLabel', () => {
	it('labels every biorhythm status and hides unknown ones', () => {
		expect(['Study', 'FreeTime', 'Relax', 'Sleep', 'WakeUp'].map(botNowStatusLabel)).toEqual([
			'おべんきょう中',
			'自由時間',
			'のんびり中',
			'おやすみ中',
			'おはよう',
		]);
		expect(botNowStatusLabel('Dance')).toBe('');
	});
});

describe('BotNowContent', () => {
	it('shows the sprite at its own size with the status and time', () => {
		const { body } = render(BotNowContent, { props: { sprite, hour: 12 } });
		expect(body).toContain('いまのbotたん');
		expect(body).toContain('width="128"');
		expect(body).toContain('height="128"');
		expect(body).toContain('alt="いまのbotたん（おべんきょう中）"');
		expect(body).toContain('おべんきょう中');
		expect(body).toContain('17:40');
		expect(body).not.toContain('role="status"');
	});

	it('keeps the stage size with a spinner while loading', () => {
		const { body } = render(BotNowContent, { props: { hour: 12 } });
		expect(body).toContain('role="status"');
		expect(body).toContain('height: 152px');
		expect(body).not.toContain('<img');
	});

	it('translates the heading and status', () => {
		setLocalePreference('en');
		const { body } = render(BotNowContent, {
			props: { sprite: { ...sprite, status: 'Sleep' }, hour: 12 },
		});
		expect(body).toContain('Bot-tan now');
		expect(body).toContain('alt="Bot-tan now (Sleeping)"');
	});

	it('omits the label for an unknown status', () => {
		const { body } = render(BotNowContent, {
			props: { sprite: { ...sprite, status: 'Dance' }, hour: 12 },
		});
		expect(body).toContain('alt="いまのbotたん"');
		expect(body).toMatch(/<p class="bot-now-status[^"]*"><\/p>/);
	});

	it('draws the sun by day and the moon with stars at night', () => {
		const day = render(BotNowContent, { props: { sprite, hour: 12 } }).body;
		expect(day).toContain('#ffc93c');
		expect(day).not.toContain('#fff7c8');
		const night = render(BotNowContent, { props: { sprite, hour: 0 } }).body;
		expect(night).toContain('#fff7c8');
		expect(night).not.toContain('#ffc93c');
		expect(night).toContain('opacity="1"');
	});
});
