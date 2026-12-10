import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import { clearLocalePreference, setLocalePreference } from '$lib/i18n/i18n.svelte';
import BotNowContent from './BotNowContent.svelte';
import BotNowStrip from './BotNowStrip.svelte';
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

describe('BotNowContent collapse button', () => {
	it('shows no collapse button in the sidebar', () => {
		const { body } = render(BotNowContent, { props: { sprite, hour: 12 } });
		expect(body).not.toContain('いまのbotたんを小さくする');
		expect(body).not.toContain('aria-expanded');
	});

	it('shows a collapse button when expanded from the feed strip', () => {
		const { body } = render(BotNowContent, {
			props: { sprite, hour: 12, onCollapse: () => {} },
		});
		expect(body).toContain('aria-expanded="true"');
		expect(body).toContain('aria-label="いまのbotたんを小さくする"');
	});
});

describe('BotNowContent image share (UI-18)', () => {
	it('overlays the share button on the scene once the sprite has loaded', () => {
		const { body } = render(BotNowContent, { props: { sprite, hour: 12 } });
		const stage = body.slice(body.indexOf('class="bot-now-stage'), body.indexOf('bot-now-status'));
		expect(stage).toContain('aria-label="いまのbotたんを画像でシェアする"');
	});

	it('shows no share button on the collapsed strip', () => {
		const { body } = render(BotNowStrip, { props: { sprite, hour: 12, onExpand: () => {} } });
		expect(body).not.toContain('画像でシェア');
	});

	it('shows no share button while loading', () => {
		const { body } = render(BotNowContent, { props: { hour: 12 } });
		expect(body).not.toContain('画像でシェア');
	});
});

describe('BotNowStrip', () => {
	const onExpand = () => {};
	const text = (html: string) => html.replace(/<[^>]*>/g, '').trim();

	it('draws the scene across the strip as a picture without any text', () => {
		const { body } = render(BotNowStrip, { props: { sprite, hour: 12, onExpand } });
		expect(body).toContain('aria-expanded="false"');
		expect(body).toContain('aria-label="いまのbotたん（おべんきょう中）を大きく見る"');
		expect(body).toContain('height: 80px');
		expect(body).toContain('width="64"');
		expect(body).toContain('height="64"');
		expect(body).toContain('alt=""');
		expect(body).toContain('#ffc93c');
		expect(text(body)).toBe('');
		// 右下の展開アイコン（下向きの山形）は読み上げない。
		expect(body).toMatch(/class="bot-now-strip-expand[^"]*" aria-hidden="true"/);
		expect(body).toContain('m6 9 6 6 6-6');
		expect(body).not.toContain('<time');
		expect(body).not.toContain('role="status"');
	});

	it('keeps its height with a spinner while loading', () => {
		const { body } = render(BotNowStrip, { props: { hour: 12, onExpand } });
		expect(body).toContain('role="status"');
		expect(body).toContain('height: 80px');
		expect(body).not.toContain('<img');
		expect(body).toContain('aria-label="いまのbotたんを大きく見る"');
	});

	it('translates the accessible name and omits unknown statuses', () => {
		setLocalePreference('en');
		const en = render(BotNowStrip, {
			props: { sprite: { ...sprite, status: 'Sleep' }, hour: 12, onExpand },
		}).body;
		expect(en).toContain('aria-label="Show Bot-tan now larger (Sleeping)"');
		clearLocalePreference();
		const unknown = render(BotNowStrip, {
			props: { sprite: { ...sprite, status: 'Dance' }, hour: 12, onExpand },
		}).body;
		expect(unknown).toContain('aria-label="いまのbotたんを大きく見る"');
	});
});
