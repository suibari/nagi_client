import { describe, expect, it } from 'vitest';
import { ja } from '$lib/i18n/ja';
import { en } from '$lib/i18n/en';
import { BOT_AUTOMATION_SECTIONS } from './switches';

// PROFILE-23。
describe('bot automation switches', () => {
	const keys = BOT_AUTOMATION_SECTIONS.flatMap((section) => section.items.map((item) => item.key));

	it('lists every bot automation switch once, and not activity analysis', () => {
		expect([...keys].sort()).toEqual(
			[
				'autoReaction',
				'drawingGift',
				'homeDigest',
				'postAssist',
				'radio',
				'spacesBadge',
				'videoSelection',
			].sort(),
		);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('does not name the emoji suggestions or show API names on the page', () => {
		const text = Object.entries({ ...ja, ...en })
			.filter(([key]) => key.startsWith('botAutomation') || key.startsWith('settingsBotAutomation'))
			.map(([, value]) => String(value))
			.join('\n');
		expect(text).not.toMatch(/絵文字サジェスト|絵文字の候補|emoji suggestion/i);
		expect(text).not.toMatch(/com\.suibari|featureSwitches|videoSelection|drawingGift/);
	});
});
