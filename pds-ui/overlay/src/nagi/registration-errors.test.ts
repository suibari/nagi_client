import { describe, expect, it } from 'vitest';
import { ApiError } from '../lib/api';
import en from './en.json';
import ja from './ja.json';
import { isHandleName, registrationErrorKey } from './registration-errors';

const keys = (value: object, prefix = ''): string[] =>
	Object.entries(value).flatMap(([key, child]) =>
		typeof child === 'object' ? keys(child, `${prefix}${key}.`) : [`${prefix}${key}`],
	);

describe('registration messages', () => {
	it('covers the same screens in Japanese and English', () => {
		expect(keys(en.nagi)).toEqual(keys(ja.nagi));
	});

	it('never shows protocol terms on the first screens', () => {
		expect(JSON.stringify([ja.nagi, en.nagi])).not.toMatch(/PDS|did:|com\.suibari/);
	});

	it.each([
		['Handle already taken', 'nagi.register.handleTaken'],
		['Invalid handle format', 'nagi.errors.handleFormat'],
		['Email already registered', 'nagi.errors.emailTaken'],
		['Invalid email address', 'nagi.errors.emailInvalid'],
		['Password must be at least 8 characters', 'nagi.errors.passwordLength'],
		['An invite code is required', 'nagi.errors.inviteRequired'],
		['Token has expired', 'nagi.errors.codeInvalid'],
		['An error occurred', 'nagi.errors.generic'],
	])('maps "%s"', (message, key) => {
		expect(registrationErrorKey(message)).toBe(key);
	});

	it('explains rate limits by status', () => {
		expect(registrationErrorKey(new ApiError(429, 'RateLimitExceeded', 'x'))).toBe(
			'nagi.errors.rateLimited',
		);
	});

	it.each([
		['alice', true],
		['a-1', true],
		['ab', false],
		['-abc', false],
		['abc-', false],
		['al.ice', false],
		['ありす', false],
	])('accepts %s as a handle name: %s', (name, expected) => {
		expect(isHandleName(name)).toBe(expected);
	});
});
