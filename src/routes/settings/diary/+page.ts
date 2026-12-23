import { redirect } from '@sveltejs/kit';

// PROFILE-24。日記を書く時間はアクティビティ解析の画面で設定する。
export const load = () => {
	redirect(307, '/settings/activity-analysis');
};
