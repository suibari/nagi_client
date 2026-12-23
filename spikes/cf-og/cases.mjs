const D = 'did:plc:uixgxpiqf4i63p6rgpu7ytmx';
const base = [
	['profile', `/api/profile-card?did=${D}`],
	['post', `/api/post-card?did=${D}&rkey=3n5dvft437r2z&kind=post`],
	['advent', `/api/advent-card?day=1&year=2026`],
	['wrapped', `/api/wrapped-card?did=${D}&year=2026`],
	['omikuji', `/api/omikuji-card?did=${D}&year=2027`],
];
export const CASES = base.flatMap(([n, p]) => [
	[`${n}-ja`, p],
	[`${n}-en`, `${p}&lang=en`],
]);
export const SPA_CASES = [
	['spa-profile', `/profile/${D}`],
	['spa-thread', `/thread/${D}/3n5dvft437r2z`],
];
export const N = Number(process.env.N ?? 10);
export const OUT = `${process.env.HOME}/.cache/cf532`;
export const stats = (xs) => {
	const s = [...xs].sort((a, b) => a - b);
	const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
	return { median: q(0.5), p90: q(0.9), min: s[0], max: s.at(-1) };
};
