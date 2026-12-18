import { describe, expect, it } from 'vitest';
import { drawnTier, drawnTierLevelUp, nextDrawnTier } from './drawn-tier';

describe('drawnTier（CARD-15）', () => {
	it('N・R は 4・8・16・32 枚で銀・金・赤・プリズム', () => {
		expect(drawnTier('N', 3)).toBeUndefined();
		expect(drawnTier('N', 4)).toBe('silver');
		expect(drawnTier('R', 8)).toBe('gold');
		expect(drawnTier('N', 16)).toBe('red');
		expect(drawnTier('R', 31)).toBe('red');
		expect(drawnTier('N', 32)).toBe('prism');
		expect(drawnTier('N', 100)).toBe('prism');
	});

	it('SR・UR は 2・4・8・16 枚', () => {
		expect(drawnTier('SR', 1)).toBeUndefined();
		expect(drawnTier('SR', 2)).toBe('silver');
		expect(drawnTier('UR', 4)).toBe('gold');
		expect(drawnTier('UR', 8)).toBe('red');
		expect(drawnTier('SR', 16)).toBe('prism');
	});

	it('AAR は 2・3・4・5 枚', () => {
		expect(drawnTier('AAR', 1)).toBeUndefined();
		expect(drawnTier('AAR', 2)).toBe('silver');
		expect(drawnTier('AAR', 3)).toBe('gold');
		expect(drawnTier('AAR', 4)).toBe('red');
		expect(drawnTier('AAR', 5)).toBe('prism');
	});

	it('累計が無い（他人のカード・導入前）ときは色を付けない', () => {
		expect(drawnTier('AAR', undefined)).toBeUndefined();
		expect(drawnTier('N', 0)).toBeUndefined();
	});
});

describe('nextDrawnTier', () => {
	it('次の段階と残り枚数を返す', () => {
		expect(nextDrawnTier('N', 0)).toEqual({ tier: 'silver', remaining: 4 });
		expect(nextDrawnTier('N', 5)).toEqual({ tier: 'gold', remaining: 3 });
		expect(nextDrawnTier('AAR', 4)).toEqual({ tier: 'prism', remaining: 1 });
		expect(nextDrawnTier('AAR', 5)).toBeUndefined();
	});
});

describe('drawnTierLevelUp', () => {
	it('引いた1枚で段階に届いたときだけ前後を返す', () => {
		expect(drawnTierLevelUp('N', 4)).toEqual({ from: undefined, to: 'silver' });
		expect(drawnTierLevelUp('N', 5)).toBeUndefined();
		expect(drawnTierLevelUp('SR', 4)).toEqual({ from: 'silver', to: 'gold' });
		expect(drawnTierLevelUp('AAR', 5)).toEqual({ from: 'red', to: 'prism' });
		expect(drawnTierLevelUp('N', undefined)).toBeUndefined();
	});
});
