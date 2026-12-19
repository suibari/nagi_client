import { afterEach, describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import type { PostView } from '$lib/api/types';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { ja } from '$lib/i18n/ja';
import PostUnavailableNotice from './PostUnavailableNotice.svelte';
import QuoteCard from './QuoteCard.svelte';

const AUTHOR = 'did:plc:quiet';
const pdsNote = ja.postModerationPdsNote;
const WARNING = /class="post-unavailable[^"]*\bwarning\b/;
const show = (reason?: PostView['unavailableReason']) =>
	render(PostUnavailableNotice, { props: { reason, authorDid: AUTHOR } }).body;

afterEach(() => session.set(null));

describe('PostUnavailableNotice (FEED-28)', () => {
	it('shows a neutral notice for an inactive account instead of saying the post was deleted', () => {
		const body = show('account-inactive');
		expect(body).toContain(ja.postAccountInactive);
		expect(body).not.toContain(ja.postDeleted);
		expect(body).not.toMatch(WARNING);
		expect(body).toContain(show(undefined).match(/<path d="[^"]+"/)?.[0]);
	});

	it('keeps the warning look for moderation reasons', () => {
		expect(show('moderation-policy')).toMatch(WARNING);
		expect(show('operator-hidden')).toMatch(WARNING);
	});

	it('does not tell the author that the post remains in their PDS when the account is inactive', () => {
		session.set({ did: AUTHOR } as unknown as OAuthSession);
		expect(show('account-inactive')).not.toContain(pdsNote);
		expect(show('moderation-policy')).toContain(pdsNote);
		expect(show('processing-failed')).toContain(pdsNote);
		expect(show('operator-hidden')).not.toContain(pdsNote);
	});

	it('keeps the PDS note away from other viewers', () => {
		session.set({ did: 'did:plc:someone' } as unknown as OAuthSession);
		expect(show('moderation-policy')).not.toContain(pdsNote);
	});

	it('treats unknown reasons like a deleted post', () => {
		const body = show('something-new' as PostView['unavailableReason']);
		expect(body).toContain(ja.postDeleted);
		expect(body).not.toMatch(WARNING);
	});

	it('shows the same notice inside a quote card', () => {
		const post: PostView = {
			uri: `at://${AUTHOR}/app.nagi.feed.post/q`,
			cid: 'q',
			author: { did: AUTHOR, handle: 'quiet.test' },
			text: '',
			createdAt: '2026-01-01T00:00:00Z',
			indexedAt: '2026-01-01T00:00:00Z',
			reactions: [],
			isBot: false,
			isAffirmation: false,
			deleted: true,
			unavailableReason: 'account-inactive',
		};
		const { body } = render(QuoteCard, { props: { post } });
		expect(body).toContain(ja.postAccountInactive);
	});
});
