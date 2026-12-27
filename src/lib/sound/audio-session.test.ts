// iPhone の消音スイッチに従わせる設定（audioSession.type = 'ambient'）
import { describe, expect, it } from 'vitest';
import { preferAmbientAudio } from './audio-session';

describe('消音スイッチに従う', () => {
	it('audioSession があれば ambient にする', () => {
		const nav = { audioSession: { type: 'auto' } } as unknown as Navigator;
		preferAmbientAudio(nav);
		expect((nav as unknown as { audioSession: { type: string } }).audioSession.type).toBe(
			'ambient',
		);
	});

	it('audioSession がないブラウザでは何もしない', () => {
		const nav = {} as Navigator;
		expect(() => preferAmbientAudio(nav)).not.toThrow();
		expect(nav).toEqual({});
		expect(() => preferAmbientAudio(undefined)).not.toThrow();
	});

	it('設定で例外が出ても止まらない', () => {
		const nav = {
			audioSession: {
				set type(_: string) {
					throw new Error('not allowed');
				},
			},
		} as unknown as Navigator;
		expect(() => preferAmbientAudio(nav)).not.toThrow();
	});
});
