<script lang="ts">
	import { onMount } from 'svelte';
	import { getBotSprite } from '$lib/api/appview';
	import type { BotSpriteView } from '$lib/api/types';
	import BotNowContent from '$lib/bot-now/BotNowContent.svelte';
	import { jstHour } from '$lib/bot-now/sky';
	import { startVisiblePolling } from '$lib/polling';

	/** 右サイドバーの「いまのbotたん」（UI-14）。 */

	// 右サイドバーは 1180px 未満で CSS により消える（shell.css）。見えない幅では取得しない。
	const WIDE = '(min-width: 1180px)';
	const POLL_MS = 5 * 60_000;

	let wide = $state(false);
	/** 空の時刻。太陽と月が少しずつ動くよう1分ごとに進める。 */
	let hour = $state(jstHour());
	let sprite = $state<BotSpriteView>();
	/** 最初の取得が終わったか。終わって絵が無ければ枠ごと出さない。 */
	let settled = $state(false);

	async function load() {
		if (!wide) return;
		try {
			const result = await getBotSprite();
			sprite = result.sprite ?? undefined;
		} catch {
			// 取り直しの失敗では表示中の絵を残す。最初の失敗なら sprite が無いので枠を出さない。
		} finally {
			settled = true;
		}
	}

	onMount(() => {
		const query = matchMedia(WIDE);
		wide = query.matches;
		const onChange = () => {
			wide = query.matches;
			if (wide && !settled) void load();
		};
		query.addEventListener('change', onChange);
		const stop = startVisiblePolling(() => void load(), POLL_MS, { onReturn: true });
		void load();
		const clock = setInterval(() => (hour = jstHour()), 60_000);
		return () => {
			query.removeEventListener('change', onChange);
			clearInterval(clock);
			stop();
		};
	});
</script>

{#if wide && (sprite || !settled)}
	<BotNowContent {sprite} {hour} />
{/if}
