import { afterEach, describe, expect, it, vi } from 'vitest';
import { setPrivateListMember } from '$lib/api/appview';
import { drafts, type ComposerSnapshot } from '$lib/drafts/drafts.svelte';
import { session, type OAuthSession } from '$lib/oauth/session.svelte';
import { handOffPrivateSpace, migratePrivateData } from './controller';
import { privateStorage } from './state.svelte';

function account(name: string) {
	const fetchHandler = vi.fn<(path: string, options?: RequestInit) => Promise<Response>>();
	const oauth = { did: `did:plc:${name}`, fetchHandler } as unknown as OAuthSession;
	return { oauth, fetchHandler };
}

afterEach(async () => {
	session.set(null);
	privateStorage.clear();
	await drafts.load(undefined);
});

describe('private data follows the initiating OAuth session', () => {
	it('finishes migration cleanup with the original account after a session switch', async () => {
		const owner = account('owner');
		const other = account('other');
		const exported = Promise.withResolvers<Response>();
		const exporting = Promise.withResolvers<void>();
		owner.fetchHandler.mockImplementation(async (path) => {
			if (path.endsWith('.exportPrivateData')) {
				exporting.resolve();
				return exported.promise;
			}
			if (path.includes('.listRecords')) return Response.json({ records: [] });
			return Response.json({ storage: 'migrating', enabled: true });
		});
		session.set(owner.oauth);
		const migration = migratePrivateData(() => undefined);
		await exporting.promise;
		session.set(other.oauth);
		exported.resolve(Response.json({ records: [] }));
		await expect(migration).rejects.toThrow('OAuth session changed');
		expect(owner.fetchHandler).toHaveBeenLastCalledWith(
			'/xrpc/com.suibari.nagi.abortPrivateSpaceMigration',
			expect.objectContaining({ method: 'POST' }),
		);
		expect(other.fetchHandler).not.toHaveBeenCalled();
	});

	it('keeps a synchronization request with its owner when the active account changes', async () => {
		const owner = account('owner');
		const other = account('other');
		const token = Promise.withResolvers<Response>();
		owner.fetchHandler.mockReturnValueOnce(token.promise);
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		const sync = handOffPrivateSpace({ force: true });
		session.set(other.oauth);
		token.resolve(Response.json({ token: 'test-placeholder' }));
		await sync;
		expect(owner.fetchHandler).toHaveBeenCalledTimes(1);
		expect(other.fetchHandler).not.toHaveBeenCalled();
	});

	it('does not redirect a deferred AppView write to the newly selected account', async () => {
		const owner = account('owner');
		const other = account('other');
		const pending = Promise.withResolvers<Response>();
		owner.fetchHandler.mockReturnValueOnce(pending.promise);
		session.set(owner.oauth);
		const saving = setPrivateListMember('did:plc:friend', true);
		session.set(other.oauth);
		privateStorage.apply(other.oauth.did, { storage: 'space', enabled: true });
		pending.resolve(Response.json({ error: 'moved_to_private_space' }, { status: 409 }));
		await expect(saving).rejects.toMatchObject({ code: 'moved_to_private_space' });
		expect(other.fetchHandler).not.toHaveBeenCalled();
	});

	it('discards a draft save that is waiting for its original image upload', async () => {
		const owner = account('owner');
		const other = account('other');
		const upload = Promise.withResolvers<Response>();
		const uploading = Promise.withResolvers<void>();
		owner.fetchHandler.mockImplementationOnce(() => {
			uploading.resolve();
			return upload.promise;
		});
		session.set(owner.oauth);
		privateStorage.apply(owner.oauth.did, { storage: 'space', enabled: true });
		const snapshot: ComposerSnapshot = {
			text: 'Synthetic draft',
			attachments: [
				{
					id: 'image',
					blob: new Blob(['synthetic'], { type: 'image/png' }),
					previewUrl: '',
					alt: '',
					aspectRatio: { width: 1, height: 1 },
				},
			],
			linkCards: [],
			mentions: [],
			emojis: [],
			dismissedUrls: [],
		};
		const saving = drafts.save(owner.oauth.did, snapshot);
		await uploading.promise;
		session.set(other.oauth);
		upload.resolve(
			Response.json({
				blob: { ref: { $link: 'test-placeholder' }, mimeType: 'image/png', size: 9 },
			}),
		);
		await expect(saving).rejects.toThrow('OAuth session changed');
		expect(owner.fetchHandler).toHaveBeenCalledTimes(1);
		expect(other.fetchHandler).not.toHaveBeenCalled();
	});

	it('does not restore or remove a draft after switching during its image read', async () => {
		const owner = account('owner');
		const other = account('other');
		const image = Promise.withResolvers<Response>();
		const readingImage = Promise.withResolvers<void>();
		const summary = {
			id: 'draft',
			text: 'Synthetic draft',
			linkCardCount: 0,
			createdAt: '2026-12-02T00:00:00Z',
			updatedAt: '2026-12-02T00:00:00Z',
		};
		owner.fetchHandler.mockImplementation(async (path) => {
			if (path.endsWith('.getDrafts')) return Response.json({ drafts: [summary] });
			if (path.includes('.getDraft?'))
				return Response.json({
					...summary,
					mentions: [],
					emojis: [],
					linkCards: [],
					dismissedUrls: [],
					images: [
						{
							image: { ref: { $link: 'test-placeholder' }, mimeType: 'image/png' },
							alt: '',
							aspectRatio: { width: 1, height: 1 },
						},
					],
				});
			readingImage.resolve();
			return image.promise;
		});
		session.set(owner.oauth);
		await drafts.load(owner.oauth.did);
		const restoring = drafts.restore(summary.id);
		await readingImage.promise;
		session.set(other.oauth);
		other.fetchHandler.mockResolvedValue(Response.json({ drafts: [] }));
		await drafts.load(other.oauth.did);
		image.resolve(new Response('synthetic', { headers: { 'content-type': 'image/png' } }));
		await expect(restoring).resolves.toBeUndefined();
		expect(drafts.entries).toEqual([]);
		expect(owner.fetchHandler.mock.calls.map(([path]) => path)).toEqual([
			'/xrpc/com.suibari.nagi.getDrafts',
			'/xrpc/com.suibari.nagi.getDrafts',
			'/xrpc/com.suibari.nagi.getDraft?id=draft',
			expect.stringContaining('/xrpc/com.atproto.space.getBlob?'),
		]);
		expect(other.fetchHandler).toHaveBeenCalledTimes(2);
	});
});
