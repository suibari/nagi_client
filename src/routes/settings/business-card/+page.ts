import { redirect } from '@sveltejs/kit';

export const load = ({ url }) => {
	redirect(307, `/settings/card${url.search}`);
};
