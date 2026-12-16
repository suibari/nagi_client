import type { ProfileAppView } from '$lib/api/types';
import { m } from '$lib/i18n/i18n.svelte';
import { TRILINES_ORIGIN } from '$lib/trilines/records';

export type ProfileAppId = ProfileAppView['id'];

const APPS: Record<ProfileAppId, { name: () => string; icon: string; url: string }> = {
	trilinesat: {
		name: () => m.profileAppTrilines(),
		icon: '/trilinesat-favicon.png',
		url: TRILINES_ORIGIN,
	},
	meyasuat: {
		name: () => m.profileAppMeyasuat(),
		icon: '/meyasuat-icon.png',
		url: 'https://meyasuat.suibari.com',
	},
	attrpg: {
		name: () => m.profileAppAttrpg(),
		icon: '/attrpg-icon.png',
		url: 'https://attrpg.suibari.com',
	},
};

export const profileApp = (id: ProfileAppId) => APPS[id];

const isKnown = (id: string): id is ProfileAppId => Object.hasOwn(APPS, id);

/** AppView の一覧から、このクライアントが描けるものだけを残す（API-27）。 */
export const knownApps = (ids: readonly string[] | undefined): ProfileAppId[] =>
	(ids ?? []).filter(isKnown);

const JOBS: Record<string, () => string> = {
	detective: () => m.attrpgJobDetective(),
	police: () => m.attrpgJobPolice(),
	doctor: () => m.attrpgJobDoctor(),
	engineer: () => m.attrpgJobEngineer(),
	medium: () => m.attrpgJobMedium(),
	monk: () => m.attrpgJobMonk(),
	streamer: () => m.attrpgJobStreamer(),
	athlete: () => m.attrpgJobAthlete(),
	keeper: () => m.attrpgJobKeeper(),
	kid: () => m.attrpgJobKid(),
	highschooler: () => m.attrpgJobHighschooler(),
	idol: () => m.attrpgJobIdol(),
};

/** あっとTRPGの職業名。知らない職業は識別子を見せず、何も出さない。 */
export const attrpgJobName = (job: string): string | undefined =>
	Object.hasOwn(JOBS, job) ? JOBS[job]() : undefined;
