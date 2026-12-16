<script lang="ts">
	let { name, size = 22 }: { name: string; size?: number } = $props();
	const paths: Record<string, string> = {
		home: 'M3 10.8 12 3.5l9 7.3M5.8 9.2V20h12.4V9.2',
		heart:
			'M12 20.2S4.3 15.6 2.8 10.9C1.7 7.4 4.2 4.5 7.3 4.5c1.9 0 3.4 1 4.7 2.9 1.3-1.9 2.8-2.9 4.7-2.9 3.1 0 5.6 2.9 4.5 6.4C19.7 15.6 12 20.2 12 20.2Z',
		heartFilled:
			'M12 20.2S4.3 15.6 2.8 10.9C1.7 7.4 4.2 4.5 7.3 4.5c1.9 0 3.4 1 4.7 2.9 1.3-1.9 2.8-2.9 4.7-2.9 3.1 0 5.6 2.9 4.5 6.4C19.7 15.6 12 20.2 12 20.2Z',
		bell: 'M6 9.5a6 6 0 0 1 12 0c0 4.6 1.7 5.8 1.7 5.8H4.3S6 14.1 6 9.5M10.3 19a1.8 1.8 0 0 0 3.4 0',
		bellOff:
			'M6 9.5a6 6 0 0 1 12 0c0 4.6 1.7 5.8 1.7 5.8H4.3S6 14.1 6 9.5M10.3 19a1.8 1.8 0 0 0 3.4 0M4 4l16 16',
		settings: 'M4 21v-6M4 11V3M12 21v-9M12 8V3M20 21v-4M20 13V3M1.5 15h5M9.5 12h5M17.5 17h5',
		user: 'M20 20.5v-1.4a4.6 4.6 0 0 0-4.6-4.6H8.6A4.6 4.6 0 0 0 4 19.1v1.4M12 10.8a3.9 3.9 0 1 0 0-7.8 3.9 3.9 0 0 0 0 7.8Z',
		trash: 'M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6',
		reply: 'M9 8 4 12l5 4v-3h4.5c3.2 0 5.2 1.2 6.5 4-0.2-5.5-2.8-8-7.5-8H9V8Z',
		replyOff: 'M9 8 4 12l5 4v-3h4.5c3.2 0 5.2 1.2 6.5 4-0.2-5.5-2.8-8-7.5-8H9V8ZM3 3l18 18',
		quote: 'M7 7h4v4H7v5H4v-5c0-2.2 1-3.5 3-4ZM17 7h3v4h-3v5h-3v-5c0-2.2 1-3.5 3-4Z',
		share: 'M8 9H5v11h14V9h-3M12 15V3M8 7l4-4 4 4',
		gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7C10.5 4 7 3.5 7 6s3 1 5 1M12 7c1.5-3 5-3.5 5-1s-3 1-5 1',
		lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2',
		// 初凪のおみくじ。細長い紙を紐に結んだ形。
		omikuji: 'M3 5h18M9 5v15h6V5M9 9h6M12 12v5M10 3.5 12 5l2-1.5',
		download: 'M4 16v3.5h16V16M12 3v12M7.5 10.5 12 15l4.5-4.5',
		logout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
		profile: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z',
		sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
		sound: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.5 9a4.2 4.2 0 0 1 0 6M18.2 6.5a7.8 7.8 0 0 1 0 11',
		language: 'M4 5h11M9.5 3v2M6 5c.7 4 3.2 7 7 9M13 5c-.8 4-3.4 7.4-7 9M14 21l4-10 4 10M15.5 17h5',
		info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 10v7M12 7h.01',
		emoji: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM8 14.2a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01',
		chevron: 'm9 18 6-6-6-6',
		chevronDown: 'm6 9 6 6 6-6',
		image: 'M4 5h16v14H4V5Zm0 11 4.5-4.5 3.5 3 2.5-2.5 5.5 5M9 9h.01',
		drag: 'M8 5h.01M16 5h.01M8 12h.01M16 12h.01M8 19h.01M16 19h.01',
		close: 'M5 5l14 14M19 5 5 19',
		check: 'm5 12.5 5 5L19 7',
		checkCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.5 12.3l2.4 2.4 4.6-4.9',
		sprout:
			'M7 20h10M10 20c5.5-2.5.8-6.4 3-10M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8ZM14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2Z',
		flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
		chart: 'M4 4v15.5h16M7.5 15l3.5-4 3 2.5 5-6',
		plus: 'M12 5v14M5 12h14',
		folderPlus: 'M3 6h7l2 2h9v11H3V6ZM16 11v5M13.5 13.5h5',
		send: 'M3 11.5 21 3l-8.5 18-2.2-7.3L3 11.5Zm7.3 2.2L21 3',
		refresh: 'M20 7v5h-5M4 17v-5h5M6.1 8.5A7 7 0 0 1 18.7 7M5.3 17A7 7 0 0 0 17.9 15.5',
		more: 'm7 10 5 5 5-5',
		mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
		moreHorizontal: 'M5 12h.01M12 12h.01M19 12h.01',
		cancel: 'M6 6l12 12M18 6 6 18',
		emojiPlus:
			'M21 12a9 9 0 1 1-9-9M8 14.2a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01M18.5 2.5v6M21.5 5.5h-6',
		markdown: 'M3 6h18v12H3V6Zm3 9V9l2.5 3L11 9v6M15 9v4.5M13 13l2 2 2-2',
		text: 'M4 5h16M4 10h16M4 15h11M4 20h7',
		shield: 'M12 3l7 3v6c0 4.2-2.8 7.4-7 9-4.2-1.6-7-4.8-7-9V6l7-3Zm-3 9 2 2 4-4',
		draft: 'M14 3H6.5v18h11V6.5L14 3Zm0 0v3.5h3.5M9 12h6M9 16h4',
		blog: 'M3.5 5.5c2.8-.7 5.7.1 8.5 2.3v11.7c-2.8-2.2-5.7-3-8.5-2.3V5.5Zm17 0c-2.8-.7-5.7.1-8.5 2.3v11.7c2.8-2.2 5.7-3 8.5-2.3V5.5Z',
		hide: 'M2 12s3.5-6 10-6c1.7 0 3.2.4 4.5 1M22 12s-3.5 6-10 6c-1.7 0-3.2-.4-4.5-1M4 4l16 16M9.9 9.9a3 3 0 0 0 4.2 4.2',
		warning: 'M12 3 22 21H2L12 3ZM12 9v5M12 18h.01',
		apps: 'M4 4h6v6H4V4Zm10 0h6v6h-6V4ZM4 14h6v6H4v-6Zm10 0h6v6h-6v-6Z',
		edit: 'M4 20h4L18.5 9.5a2 2 0 0 0-2.8-2.8L5 17.2V20ZM14 6l4 4',
		clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 7v5l3.5 2',
		external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
		link: 'M9.5 14.5 14.5 9.5M10.5 6.5 12 5a4 4 0 0 1 6 6l-1.5 1.5M13.5 17.5 12 19a4 4 0 0 1-6-6l1.5-1.5',
		hash: 'M9 3 7 21M17 3l-2 18M4 8.5h16M3 15.5h16',
		search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.2 15.2 20 20',
		newspaper:
			'M3 6h13v13H5a2 2 0 0 1-2-2V6Zm13 3h5v8a2 2 0 0 1-2 2h-3M6.5 9.5h6M6.5 12.5h6M6.5 15.5h4',
		megaphone: 'M4 10v4h3l9 4.5v-13L7 10H4ZM8 14.5 9.5 20H12l-1.5-4.2M19 9.5a3.5 3.5 0 0 1 0 5',
		pin: 'M8 3h8l-1 6 3 3v2h-5v7l-1 1-1-1v-7H6v-2l3-3-1-6Z',
		// 重ねた札。ゼンカツ（全肯定カード）の入口に使う。
		cards:
			'M9 7h9v13H9V7Zm-3 3H4.5a1.5 1.5 0 0 0-1.5 1.5V19a2 2 0 0 0 2 2h9M13 11.5l1.5 1.5-1.5 1.5-1.5-1.5 1.5-1.5Z',
		music:
			'M9 18V5l11-2v13M9 9l11-2M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0ZM20 16a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z',
		bookmark: 'M6 3h12v18l-6-4-6 4V3Z',
		bookmarkFilled: 'M6 3h12v18l-6-4-6 4V3Z',
		star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.5Z',
		starFilled: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9L12 3.5Z',
		arrowUp: 'M12 19V5M5 12l7-7 7 7',
		arrowDown: 'M12 5v14M5 12l7 7 7-7',
		play: 'M8 5v14l11-7L8 5Z',
		video: 'M3 6h12v12H3V6Zm12 4.5 6-3.5v10l-6-3.5',
		// 画像の枠に再生ボタン。画像と動画のどちらも選べる追加ボタンに使う。
		media: 'M4 5h16v14H4V5Zm6.5 4.5v5l4-2.5-4-2.5Z',
		// X のロゴを他のアイコンと同じ線画で描く。
		x: 'M4 4h4.5L20 20h-4.5L4 4ZM20 4l-6.6 7.3M10.6 12.7 4 20',
		bluesky:
			'M12 10.8C10.5 7.8 6.4 3 3.7 4.8 1.8 6.1 2.8 10 3.2 11.2c.5 1.6 2.3 2 4.2 1.7-3 .5-5.6 1.8-2.1 5 2 1.9 4.6-.3 5.9-2.8.5-.9.8-1.8.9-2.7.1.9.4 1.8.9 2.7 1.3 2.5 3.9 4.7 5.9 2.8 3.5-3.2.9-4.5-2.1-5 1.9.3 3.7-.1 4.2-1.7.4-1.2 1.4-5.1-.5-6.4-2.7-1.8-6.8 3-8.3 6Z',
	};
</script>

{#if name === 'bot' || name === 'nagi'}
	<!-- botたん・Nagi は線画PNGなので、透過をマスクに使って他のアイコンと同じ currentColor で塗る -->
	<span
		class="icon icon-mask"
		class:icon-bot={name === 'bot'}
		class:icon-nagi={name === 'nagi'}
		style="width: {size}px; height: {size}px;"
		aria-hidden="true"
	></span>
{:else if name === 'bot-off' || name === 'botOff'}
	<span class="icon-bot-off-wrapper" style="width: {size}px; height: {size}px;" aria-hidden="true">
		<span class="icon icon-mask icon-bot" style="width: {size}px; height: {size}px;"></span>
		<svg
			class="icon icon-slash"
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
		>
			<line x1="4" y1="4" x2="20" y2="20" />
		</svg>
	</span>
{:else}
	<svg
		class="icon"
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill={name === 'bookmarkFilled' ||
		name === 'starFilled' ||
		name === 'heartFilled' ||
		name === 'play'
			? 'currentColor'
			: 'none'}
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"><path d={paths[name]} /></svg
	>
{/if}

<style>
	.icon-mask {
		display: inline-block;
		flex-shrink: 0;
		background-color: currentColor;
	}

	.icon-bot {
		-webkit-mask: url('/bot_icon_trans.png') center / contain no-repeat;
		mask: url('/bot_icon_trans.png') center / contain no-repeat;
	}

	.icon-nagi {
		-webkit-mask: url('/nagi_icon_trans.png') center / contain no-repeat;
		mask: url('/nagi_icon_trans.png') center / contain no-repeat;
	}

	.icon-bot-off-wrapper {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-shrink: 0;
	}

	.icon-slash {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
</style>
