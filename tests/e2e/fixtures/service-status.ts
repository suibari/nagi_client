import { expect, type Locator } from '@playwright/test';

const PAGES = {
	ja: { url: 'https://bot-tan.com/status/', footer: '稼働状況', failure: '稼働状況を見る' },
	en: {
		url: 'https://bot-tan.com/en/status/',
		footer: 'Service status',
		failure: 'View service status',
	},
} as const;

/** 稼働状況へのリンクが、表示言語に合ったページを新しいタブで開く（UI-27）。 */
export async function expectStatusLink(
	scope: Locator,
	kind: 'footer' | 'failure' = 'failure',
	locale: 'ja' | 'en' = 'ja',
) {
	const link = scope.locator('a[href*="bot-tan.com"]');
	await expect(link).toHaveCount(1);
	await expect(link).toHaveText(PAGES[locale][kind]);
	await expect(link).toHaveAttribute('href', PAGES[locale].url);
	await expect(link).toHaveAttribute('target', '_blank');
	await expect(link).toHaveAttribute('rel', 'noreferrer noopener');
}

export const expectNoStatusLink = (scope: Locator) =>
	expect(scope.locator('a[href*="bot-tan.com"]')).toHaveCount(0);
