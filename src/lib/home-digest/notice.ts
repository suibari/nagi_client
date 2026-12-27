import { writable } from 'svelte/store';

/** まだ「わかった」を押していないまとめがあれば 1（UI-30 の点）。ナビから軽く読めるよう分けてある。 */
export const homeDigestUnread = writable(0);
