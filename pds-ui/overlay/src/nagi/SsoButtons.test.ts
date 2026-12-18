import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initI18n } from '../lib/i18n';
import SsoButtons from './SsoButtons.svelte';

const provider = (id: string, name: string) => ({ provider: id, name, icon: id });
const lead = 'アカウントをお持ちでない方も、下のボタンから作成できます。';

beforeEach(async () => {
	localStorage.clear();
	localStorage.setItem('tranquil-pds-locale', 'ja');
	await initI18n();
});

afterEach(() => cleanup());

describe('AUTH-15 login guidance', () => {
	it('shows the guidance above the buttons', () => {
		render(SsoButtons, {
			providers: [
				provider('google', 'Google'),
				provider('discord', 'Discord'),
				provider('github', 'GitHub'),
			],
			lead,
			divider: 'または',
		});
		const guidance = screen.getByText(lead);
		const first = screen.getByRole('button', { name: 'Googleで続ける' });
		expect(guidance.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(screen.getAllByRole('button')).toHaveLength(3);
	});

	it('shows nothing when no service is enabled', () => {
		render(SsoButtons, { providers: [], lead, divider: 'または' });
		expect(screen.queryByText(lead)).toBeNull();
		expect(document.querySelector('.nagi-sso')).toBeNull();
	});
});
