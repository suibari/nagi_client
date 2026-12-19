import { describe, expect, it } from 'vitest';
import { isAnalyticsFreePath } from './excluded-paths';

describe('解析を読み込まない画面', () => {
	it('引っ越しの画面だけを除く', () => {
		expect(isAnalyticsFreePath('/move-in')).toBe(true);
		expect(isAnalyticsFreePath('/move-in/')).toBe(true);
		expect(isAnalyticsFreePath('/move-into')).toBe(false);
		expect(isAnalyticsFreePath('/login')).toBe(false);
	});
});
