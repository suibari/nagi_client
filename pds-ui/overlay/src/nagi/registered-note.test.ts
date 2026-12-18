import { beforeEach, describe, expect, it } from 'vitest';
import { isLoginFlowRefusal, rememberRegistered, takeRegistered } from './registered-note';

beforeEach(() => sessionStorage.clear());

describe('AUTH-17 returning to the login screen after signing up', () => {
	it('hands the new handle to the login screen of the same request once', () => {
		rememberRegistered('urn:a', 'alice.nagi.nexus');
		expect(takeRegistered('urn:b')).toBeNull();
		expect(takeRegistered('urn:a')).toBe('alice.nagi.nexus');
		expect(takeRegistered('urn:a')).toBeNull();
	});

	it('ignores a broken note', () => {
		sessionStorage.setItem('nagi_registered', '{');
		expect(takeRegistered('urn:a')).toBeNull();
		expect(sessionStorage.getItem('nagi_registered')).toBeNull();
	});

	it('tells a login flow refusal from an expired request', () => {
		expect(
			isLoginFlowRefusal({
				error: 'invalid_request',
				error_description: 'This endpoint is only for registration flows.',
			}),
		).toBe(true);
		expect(
			isLoginFlowRefusal({
				error: 'invalid_request',
				error_description: 'Authorization request has expired.',
			}),
		).toBe(false);
		expect(isLoginFlowRefusal({ error: 'login_required' })).toBe(false);
	});
});
