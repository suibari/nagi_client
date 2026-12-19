import { describe, expect, it, vi } from 'vitest';
import handler from './missing-asset.js';

function responseMock() {
	return { status: vi.fn().mockReturnThis(), setHeader: vi.fn(), end: vi.fn() };
}

describe('missing immutable assets (#457)', () => {
	it.each(['GET', 'HEAD'])('answers %s with a 404 that no cache may keep', (method) => {
		const response = responseMock();
		handler({ method }, response);
		expect(response.status).toHaveBeenCalledWith(404);
		expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
		expect(response.setHeader).toHaveBeenCalledWith('CDN-Cache-Control', 'no-store');
		expect(response.setHeader).toHaveBeenCalledWith('Cloudflare-CDN-Cache-Control', 'no-store');
		expect(response.end).toHaveBeenCalled();
	});

	it('does not cache other methods either', () => {
		const response = responseMock();
		handler({ method: 'POST' }, response);
		expect(response.status).toHaveBeenCalledWith(405);
		expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
	});
});
