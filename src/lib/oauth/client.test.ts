import { TokenRevokedError } from '@atproto/oauth-client-browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	BLUESKY_INTERACTION_SCOPES,
	BLUESKY_VIEW_SCOPES,
	buildScope,
	CROSSPOST_SCOPE,
	EMOJI_COMMENT_COLLECTION_SCOPE,
	revokeOrDropStored,
	sessionDeletionDiagnostic,
	STANDARD_SITE_COLLECTION_SCOPES,
	TRILINES_COLLECTION_SCOPE,
} from './client';

describe('buildScope', () => {
	it('does not request Bluesky profile write permissions', () => {
		expect(
			buildScope({ crosspost: true })
				.split(' ')
				.some((scope) => scope.startsWith('repo:app.bsky.actor.profile')),
		).toBe(false);
	});
	it('always includes the 3 Lines diary collection and its assist RPC', () => {
		const base = buildScope().split(' ');
		expect(TRILINES_COLLECTION_SCOPE).toBe('repo:com.suibari.trilinesat.diary');
		expect(base).toContain(TRILINES_COLLECTION_SCOPE);
		expect(base).toContain('rpc:com.suibari.nagi.generateTrilinesAssist?aud=*');
	});
	it('includes the reaction emoji suggestions RPC (EMOJI-15)', () => {
		expect(buildScope().split(' ')).toContain('rpc:com.suibari.nagi.suggestEmojis?aud=*');
	});

	it('includes the home digest RPCs individually, not only via the permission set (#566)', () => {
		const base = buildScope().split(' ');
		expect(base).toContain('rpc:com.suibari.nagi.getHomeDigest?aud=*');
		expect(base).toContain('rpc:com.suibari.nagi.ackHomeDigest?aud=*');
	});

	it('always includes the emoji comment collection and its list RPC (AUTH-03)', () => {
		const base = buildScope().split(' ');
		expect(EMOJI_COMMENT_COLLECTION_SCOPE).toBe('repo:com.suibari.nagi.emojiExplanationComment');
		expect(base).toContain(EMOJI_COMMENT_COLLECTION_SCOPE);
		expect(base).toContain('rpc:com.suibari.nagi.getEmojiComments?aud=*');
		// 以前の解説は認証不要なので要求しない。
		expect(base.some((scope) => scope.includes('getEmojiExplanationHistory'))).toBe(false);
	});

	it('always includes standard.site and keeps Bluesky crossposting optional', () => {
		const base = buildScope().split(' ');
		for (const scope of STANDARD_SITE_COLLECTION_SCOPES) {
			expect(base.filter((value) => value === scope)).toHaveLength(1);
		}
		expect(base).not.toContain(CROSSPOST_SCOPE);
		expect(buildScope({ crosspost: true }).split(' ')).toContain(CROSSPOST_SCOPE);
	});

	it('requests the Bluesky feed reading scopes together with crossposting', () => {
		const base = buildScope().split(' ');
		const linked = buildScope({ crosspost: true }).split(' ');
		for (const scope of BLUESKY_VIEW_SCOPES) {
			expect(base).not.toContain(scope);
			expect(linked.filter((value) => value === scope)).toHaveLength(1);
		}
	});

	it('requests Bluesky interaction scopes with the same opt-in, without update, block or follow', () => {
		const base = buildScope().split(' ');
		const linked = buildScope({ crosspost: true }).split(' ');
		for (const scope of BLUESKY_INTERACTION_SCOPES) {
			expect(base).not.toContain(scope);
			expect(linked.filter((value) => value === scope)).toHaveLength(1);
		}
		const bsky = linked.filter((scope) => scope.startsWith('repo:app.bsky.'));
		expect(bsky.some((scope) => scope.includes('action=update'))).toBe(false);
		expect(bsky.every((scope) => scope.includes('action='))).toBe(true);
		expect(linked.some((scope) => scope.startsWith('repo:app.bsky.graph.'))).toBe(false);
		expect(linked).toContain('repo:app.bsky.feed.post?action=create&action=delete');
	});
});

describe('sessionDeletionDiagnostic', () => {
	const revoked = new TokenRevokedError('did:plc:bob');

	it('does not count removing another account from this device as a lost session', () => {
		expect(sessionDeletionDiagnostic(revoked, 'forget')).toBeUndefined();
		expect(sessionDeletionDiagnostic(revoked, 'data-deletion')).toBeUndefined();
	});

	it('does not count the session replaced by logging in again as lost (SEO-11)', () => {
		expect(sessionDeletionDiagnostic(revoked, 'replaced')).toBeUndefined();
	});

	it('keeps counting manual sign-outs and unexplained deletions', () => {
		expect(sessionDeletionDiagnostic(revoked, 'manual')).toBe('sign-out');
		expect(sessionDeletionDiagnostic(revoked, undefined)).toBe('session-lost-other');
		expect(sessionDeletionDiagnostic(new Error('boom'), 'forget')).toBe('session-lost-other');
	});
});

describe('revokeOrDropStored', () => {
	afterEach(() => vi.useRealTimers());

	it('leaves deletion to the library when revoke finishes', async () => {
		const dropStored = vi.fn(async () => undefined);
		await revokeOrDropStored({ revoke: async () => undefined, dropStored, timeoutMs: 1000 });
		expect(dropStored).not.toHaveBeenCalled();
	});

	it('drops the stored session when revoke fails', async () => {
		const dropStored = vi.fn(async () => undefined);
		await revokeOrDropStored({
			revoke: async () => {
				throw new Error('unreachable server');
			},
			dropStored,
			timeoutMs: 1000,
		});
		expect(dropStored).toHaveBeenCalledOnce();
	});

	it('stops waiting for a server that does not answer and drops the stored session', async () => {
		vi.useFakeTimers();
		const dropStored = vi.fn(async () => undefined);
		const done = revokeOrDropStored({
			revoke: () => new Promise<void>(() => undefined),
			dropStored,
			timeoutMs: 1000,
		});
		await vi.advanceTimersByTimeAsync(1000);
		await done;
		expect(dropStored).toHaveBeenCalledOnce();
	});
});
