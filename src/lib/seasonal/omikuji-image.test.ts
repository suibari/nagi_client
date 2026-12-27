import { describe, expect, it } from 'vitest';
import { omikujiImageFileName, wrapOmikujiText } from './omikuji-image';

const measure = (text: string) => [...text].length;

describe('おみくじの画像の折り返し（SEASON-29）', () => {
	it('日本語は文字単位で折り、句読点と小書きの仮名を行頭に置かない', () => {
		expect(wrapOmikujiText('あいうえお。かきくけこ', 5, measure)).toEqual([
			'あいうえお。',
			'かきくけこ',
		]);
		expect(wrapOmikujiText('あいうえきっと', 6, measure)).toEqual(['あいうえきっ', 'と']);
	});
	it('英語は単語の途中で折らない', () => {
		expect(wrapOmikujiText("It's a lucky year!", 10, measure)).toEqual([
			"It's a",
			'lucky',
			'year!',
		]);
	});
	it('文が無ければ行も無い', () => {
		expect(wrapOmikujiText('', 5, measure)).toEqual([]);
	});
	it('ファイル名は年で決める', () => {
		expect(omikujiImageFileName(2027)).toBe('nagi-hatsunagi-2027.png');
	});
});
