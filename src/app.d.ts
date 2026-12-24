declare global {
	const __NAGI_OAUTH_DEPLOYMENT__: import('$lib/oauth/deployment').OAuthDeployment;
	const __NAGI_UMAMI_WEBSITE_ID__: string;
	const __NAGI_VERCEL_ANALYTICS__: boolean;

	namespace App {
		interface PageState {
			signupCtaPageType?: import('$lib/analytics/signup-page-type').SignupCtaPageType;
			loginReason?: 'reaction' | 'reply' | 'quote' | 'share' | 'compose';
		}

		interface PageData {
			/** ルートが返した検索向けメタデータ。無い＝索引させない。 */
			seo?: import('$lib/seo/seo').PageSeo;
		}
	}
}

export {};
