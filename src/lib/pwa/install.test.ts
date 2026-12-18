import { describe, expect, it, vi } from 'vitest';
import { pwaInstall } from './install.svelte';

const promptEvent = (outcome: 'accepted' | 'dismissed' = 'dismissed') =>
	Object.assign(new Event('beforeinstallprompt'), {
		prompt: vi.fn(async () => {}),
		userChoice: Promise.resolve({ outcome }),
	});

describe('ホーム画面への追加（PROFILE-21）', () => {
	it('ブラウザが促せると知らせてきたときだけ、インストールできる扱いにする', async () => {
		expect(pwaInstall.installable).toBe(false);
		expect(await pwaInstall.prompt()).toBe('unavailable');
		pwaInstall.capture(new Event('beforeinstallprompt'));
		expect(pwaInstall.installable).toBe(false);
		const event = promptEvent('accepted');
		pwaInstall.capture(event);
		expect(pwaInstall.installable).toBe(true);
		expect(await pwaInstall.prompt()).toBe('accepted');
		expect(event.prompt).toHaveBeenCalledOnce();
		// 確認は1回しか出せないので、使ったら手放す。
		expect(pwaInstall.installable).toBe(false);
	});

	it('インストールされたら案内しない', () => {
		pwaInstall.capture(promptEvent());
		pwaInstall.installed();
		expect(pwaInstall.installable).toBe(false);
	});
});
