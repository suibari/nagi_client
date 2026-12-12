import { describe, expect, it } from 'vitest';
import { isInternalUrl, localReturnPath, toInternalPath } from './url';

describe('url utils', () => {
	it('should identify relative paths as internal', () => {
		expect(isInternalUrl('/profile/test')).toBe(true);
		expect(isInternalUrl('/terms')).toBe(true);
		expect(isInternalUrl('/search?tag=nagi')).toBe(true);
	});

	it('should not identify protocol relative or external URLs as internal without window', () => {
		expect(isInternalUrl('//example.com')).toBe(false);
		expect(isInternalUrl('https://example.com/foo')).toBe(false);
		expect(isInternalUrl(undefined)).toBe(false);
		expect(isInternalUrl(null)).toBe(false);
	});

	it('should convert internal URLs to relative path', () => {
		expect(toInternalPath('/profile/test')).toBe('/profile/test');
		expect(toInternalPath('https://nagi.app/profile/test?foo=bar#hash')).toBe(
			'/profile/test?foo=bar#hash',
		);
		expect(toInternalPath('https://example.com/profile/test')).toBe(undefined);
	});
});

describe('localReturnPath', () => {
	const origin = 'https://nagi.example';

	it('保留したアプリ内の経路を正規化し、クエリとフラグメントを保つ', () => {
		expect(localReturnPath('/settings/../notifications?tab=nagi#latest', origin)).toBe(
			'/notifications?tab=nagi#latest',
		);
	});

	it('経路が無い場合と別オリジンのURLを拒否する', () => {
		expect(localReturnPath(null, origin)).toBeUndefined();
		expect(localReturnPath('https://other.example/notifications', origin)).toBeUndefined();
		expect(localReturnPath('//other.example/notifications', origin)).toBeUndefined();
	});
});
