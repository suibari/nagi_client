import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initI18n } from '../lib/i18n';
import SsoButtons from './SsoButtons.svelte';

const provider = (id: string, name: string) => ({ provider: id, name, icon: id });

beforeEach(async () => {
	localStorage.clear();
	localStorage.setItem('tranquil-pds-locale', 'ja');
	await initI18n();
});

afterEach(() => cleanup());

describe('AUTH-15 service buttons', () => {
	it('shows the buttons in order with the divider', () => {
		render(SsoButtons, {
			providers: [
				provider('google', 'Google'),
				provider('discord', 'Discord'),
				provider('github', 'GitHub'),
			],
			divider: 'または',
		});
		expect(screen.getAllByRole('button').map((button) => button.textContent?.trim())).toEqual([
			'Googleで続ける',
			'Discordで続ける',
			'GitHubで続ける',
		]);
		expect(screen.getByText('または')).toBeInTheDocument();
	});

	it('shows nothing when no service is enabled', () => {
		render(SsoButtons, { providers: [], divider: 'または' });
		expect(document.querySelector('.nagi-sso')).toBeNull();
	});
});
