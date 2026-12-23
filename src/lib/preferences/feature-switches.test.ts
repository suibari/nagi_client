import { get } from 'svelte/store';
import { beforeEach, describe, expect, it } from 'vitest';
import {
	adoptFeatureSwitches,
	featureEnabled,
	featureSwitchesSettledFor,
	gateByFeature,
	markFeatureSwitchesSettled,
	resetFeatureSwitches,
	scopeFeatureSwitches,
	withoutPausedFeatures,
} from './feature-switches';
import { writable } from 'svelte/store';

// API-44・UI-27。
describe('feature switches', () => {
	beforeEach(() => resetFeatureSwitches());

	it('treats a feature as enabled until the AppView says otherwise', () => {
		expect(get(featureEnabled('activityAnalysis'))).toBe(true);
		adoptFeatureSwitches({});
		expect(get(featureEnabled('activityAnalysis'))).toBe(true);
	});

	it('adopts the confirmed value and ignores unknown or malformed entries', () => {
		adoptFeatureSwitches({
			featureSwitches: { activityAnalysis: false, radio: 'no' } as never,
		});
		expect(get(featureEnabled('activityAnalysis'))).toBe(false);
		adoptFeatureSwitches({ featureSwitches: { activityAnalysis: true } });
		expect(get(featureEnabled('activityAnalysis'))).toBe(true);
	});

	it('keeps the settled value across retries for the same account only', () => {
		adoptFeatureSwitches({ featureSwitches: { activityAnalysis: false } });
		markFeatureSwitchesSettled('did:plc:a');
		scopeFeatureSwitches('did:plc:a');
		expect(get(featureEnabled('activityAnalysis'))).toBe(false);
		expect(get(featureSwitchesSettledFor)).toBe('did:plc:a');
		scopeFeatureSwitches('did:plc:b');
		expect(get(featureEnabled('activityAnalysis'))).toBe(true);
		expect(get(featureSwitchesSettledFor)).toBeUndefined();
	});

	it('removes only the items of paused features', () => {
		const items = [{ href: '/a' }, { href: '/diary', feature: 'activityAnalysis' as const }];
		expect(withoutPausedFeatures(items, {})).toEqual(items);
		expect(withoutPausedFeatures(items, { activityAnalysis: false })).toEqual([{ href: '/a' }]);
	});

	it('hides the notice of a paused feature', () => {
		const unread = writable(3);
		const gated = gateByFeature('activityAnalysis', unread);
		expect(get(gated)).toBe(3);
		adoptFeatureSwitches({ featureSwitches: { activityAnalysis: false } });
		expect(get(gated)).toBe(0);
	});
});
