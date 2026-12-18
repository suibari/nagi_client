import { describe, expect, it } from 'vitest';
import { loginIdentifier, toHandleName } from './handle-name';

describe('AUTH-16 handle field', () => {
	it('keeps only the name when the whole handle is pasted', () => {
		expect(toHandleName('alice.nagi.nexus', 'nagi.nexus')).toBe('alice');
		expect(toHandleName('@alice.nagi.nexus', 'nagi.nexus')).toBe('alice');
		expect(toHandleName(' Alice.Nagi.Nexus ', 'nagi.nexus')).toBe('Alice');
		expect(toHandleName('@alice', 'nagi.nexus')).toBe('alice');
	});

	it('leaves other handles and partial input alone', () => {
		expect(toHandleName('alice.example.com', 'nagi.nexus')).toBe('alice.example.com');
		expect(toHandleName('a.b.nagi.nexus', 'nagi.nexus')).toBe('a.b.nagi.nexus');
		expect(toHandleName('alice.nagi', 'nagi.nexus')).toBe('alice.nagi');
		expect(toHandleName('.nagi.nexus', 'nagi.nexus')).toBe('.nagi.nexus');
		expect(toHandleName('alice.nagi.nexus', undefined)).toBe('alice.nagi.nexus');
	});

	it('builds the identifier to log in with', () => {
		expect(loginIdentifier('Alice', 'nagi.nexus')).toBe('alice.nagi.nexus');
		expect(loginIdentifier('@alice ', 'nagi.nexus')).toBe('alice.nagi.nexus');
		expect(loginIdentifier('alice.example.com', 'nagi.nexus')).toBe('alice.example.com');
		expect(loginIdentifier('did:plc:abc', 'nagi.nexus')).toBe('did:plc:abc');
		expect(loginIdentifier('a@example.com', 'nagi.nexus')).toBe('a@example.com');
		expect(loginIdentifier('alice', undefined)).toBe('alice');
		expect(loginIdentifier('', 'nagi.nexus')).toBe('');
	});
});
