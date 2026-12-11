import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import ThreadFlags from './ThreadFlags.svelte';

describe('scope badges on threads (FEED-18)', () => {
	it('shows the limited badge on a kossori thread', () => {
		const { body } = render(ThreadFlags, { props: { kossori: true } });
		expect(body).toContain('kossori-badge');
		expect(body).toContain('aria-label=');
	});

	it('shows no scope badge on a public thread', () => {
		const { body } = render(ThreadFlags, { props: { kossori: false } });
		expect(body).not.toContain('kossori-badge');
	});
});
