import { cleanup, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initI18n, setLocale } from '../lib/i18n';
import NagiFooter from './NagiFooter.svelte';

beforeEach(async () => {
	localStorage.clear();
	localStorage.setItem('tranquil-pds-locale', 'ja');
	await initI18n();
});

afterEach(() => cleanup());

describe('AUTH-19 contact on the server screens', () => {
	it('offers the contact address as a mail link', () => {
		render(NagiFooter);
		expect(screen.getByRole('link', { name: 'contact@suibari.com' })).toHaveAttribute(
			'href',
			'mailto:contact@suibari.com',
		);
		expect(screen.getByRole('contentinfo').textContent).toBe(
			'お困りのときは、contact@suibari.com までご連絡ください。',
		);
	});

	it('reads in English too', async () => {
		render(NagiFooter);
		await setLocale('en');
		await waitFor(() =>
			expect(screen.getByRole('contentinfo').textContent).toBe(
				'Need help? Contact us at contact@suibari.com.',
			),
		);
	});
});
