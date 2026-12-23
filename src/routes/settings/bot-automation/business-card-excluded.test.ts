import { describe, expect, it } from 'vitest';
import { BOT_AUTOMATION_SECTIONS } from './switches';

describe('名刺のスイッチは自動機能のページに並べない（PROFILE-24）', () => {
	it('businessCard は名刺のページだけで切り替える', () => {
		const keys = BOT_AUTOMATION_SECTIONS.flatMap((section) =>
			section.items.map((item) => item.key),
		);
		expect(keys).not.toContain('businessCard');
	});
});
