import { describe, expect, it } from 'vitest';
import type { BusinessCardCandidateView } from '$lib/api/types';
import { cardFromCandidate } from './data';

const profile = {
	did: 'did:plc:me',
	handle: 'me.test',
	displayName: 'わたし',
	avatar: '/api/blob/me/avatar',
	joinedAt: '2026-11-01T00:00:00.000Z',
};
const candidate: BusinessCardCandidateView = {
	id: '00000000-0000-4000-8000-000000000001',
	createdAt: '2026-12-23T00:00:00.000Z',
	ja: {
		comment: '散歩が好きな人。',
		tagline: '朝の散歩の人',
		tags: ['散歩', '朝', 'コーヒー', '猫'],
	},
	en: { comment: 'Loves walks.', tags: ['walks'] },
};

describe('名刺の候補を名刺の形にする（PROFILE-24・NOTIFY-18）', () => {
	it('名前とアバターはプロフィールから、紹介文とタグは候補から取る', () => {
		const card = cardFromCandidate(profile, candidate, 'ja', 'https://nagi.example');
		expect(card).toMatchObject({
			did: 'did:plc:me',
			displayName: 'わたし',
			avatar: '/api/blob/me/avatar',
			tagline: '朝の散歩の人',
			tags: ['散歩', '朝', 'コーヒー'],
			updatedAt: '2026-12-23T00:00:00.000Z',
			profileUrl: 'https://nagi.example/profile/did:plc:me',
		});
	});
	it('紹介文が無い言語ではひとことから詰める', () => {
		expect(cardFromCandidate(profile, candidate, 'en', 'https://nagi.example')?.tagline).toBe(
			'Loves walks.',
		);
	});
	it('紹介文もひとことも空なら名刺にしない', () => {
		const empty = { ...candidate, en: { comment: ' ', tags: [] } };
		expect(cardFromCandidate(profile, empty, 'en', 'https://nagi.example')).toBeUndefined();
	});
});
