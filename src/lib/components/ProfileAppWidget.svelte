<script lang="ts">
	import type { ProfileAppItem, ProfileAppView } from '$lib/api/types';
	import { postHref } from '$lib/feed/post-follow.svelte';
	import { m, relativeTime } from '$lib/i18n/i18n.svelte';
	import { session } from '$lib/oauth/session.svelte';
	import { appImage, appLink, localText, widgetStyle } from '$lib/profile/apps';
	import { trilinesEntryUrl } from '$lib/trilines/records';
	import Avatar from './Avatar.svelte';
	import Icon from './shell/Icon.svelte';

	/**
	 * 使っているアプリの1枚（PROFILE-14・PROFILE-19）。
	 * アプリの種類（id）で描き分けない。雰囲気は AppView の定義の look だけで決める（API-27）。
	 */
	let { view, ownerAvatar }: { view: ProfileAppView; ownerAvatar?: string } = $props();

	let name = $derived(localText(view.name));
	let site = $derived(appLink(view.url));
	let style = $derived(widgetStyle(view));

	/** 日記だけは、未ログインの閲覧者を Nagi のスレッドへつなぐ（PROFILE-14・AUTH-06）。 */
	function contentLink({ href, diaryUri }: NonNullable<ProfileAppView['content']>) {
		if (!diaryUri) return { href: appLink(href), external: true };
		const viewer = $session?.did;
		return viewer
			? { href: trilinesEntryUrl(diaryUri, viewer), external: true }
			: { href: postHref(diaryUri), external: false };
	}
</script>

{#snippet row(item: ProfileAppItem)}
	{#if item.label}<span class="label">{localText(item.label)}</span>{/if}
	<span class="item-main">
		<span class="item-text">{localText(item.text)}</span>
		{#if item.detail}<span class="clamp two note">{localText(item.detail)}</span>{/if}
	</span>
	{#if item.note}<span class="note count">{localText(item.note)}</span>{/if}
	{#if item.image}<img
			class="item-image"
			src={appImage(item.image.url)}
			alt={item.image.alt}
			loading="lazy"
		/>{/if}
{/snippet}

{#snippet details(content: NonNullable<ProfileAppView['content']>)}
	{#if style.look === 'record'}<span class="sleeve" aria-hidden="true"></span>{/if}
	{#if content.title}
		<span class="summary">
			{#if content.avatar}<Avatar
					actor={{
						displayName: content.avatar.name,
						avatar: content.avatar.url ?? ownerAvatar,
					}}
				/>{/if}
			<span class="summary-text">
				<span class="title clamp two">{localText(content.title)}</span>
				{#if content.note}<span class="clamp two note">{localText(content.note)}</span>{/if}
				{#if content.caption}<span class="clamp three caption">{localText(content.caption)}</span
					>{/if}
			</span>
		</span>
	{/if}
	{#if content.lead}
		<span class="lead">
			<span class="note">{localText(content.lead.label)}</span>
			<span class="clamp two">{localText(content.lead.text)}</span>
		</span>
	{/if}
	{#if content.body}
		<span class="body">
			<span class="note">{localText(content.body.label)}</span>
			<span class="clamp three">{localText(content.body.text)}</span>
		</span>
	{/if}
	{#if content.items?.length}
		<ul class="items" class:grid={content.layout === 'grid'}>
			{#each content.items as item, index (index)}
				{@const href = appLink(item.href)}
				<li>
					{#if href}<a class="item" {href} target="_blank" rel="noopener">{@render row(item)}</a>
					{:else}<span class="item">{@render row(item)}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#snippet identity()}
	<img src={appImage(view.icon)} alt="" width="28" height="28" />
	<span class="app-name">{name}</span>
{/snippet}

<li class="widget" data-app={view.id} data-look={style.look} data-size={style.size}>
	<div class="app-head">
		{#if site}
			<a
				class="identity"
				href={site}
				target="_blank"
				rel="noopener"
				aria-label={m.profileAppOpenAria({ app: name })}
			>
				{@render identity()}
				<span class="external"><Icon name="external" size={14} /></span>
			</a>
		{:else}
			<span class="identity">{@render identity()}</span>
		{/if}
		{#if view.usedAt}<time datetime={view.usedAt}>{relativeTime(view.usedAt)}</time>{/if}
	</div>
	{#if style.look === 'stickers'}
		<div class="sheet" aria-hidden="true">
			<img src={appImage(view.icon)} alt="" /><span></span><span></span>
		</div>
	{/if}
	{#if view.content}
		{@const content = view.content}
		{@const link = contentLink(content)}
		{#if link.href}
			<a
				class="content"
				href={link.href}
				target={link.external ? '_blank' : undefined}
				rel={link.external ? 'noopener' : undefined}>{@render details(content)}</a
			>
		{:else}
			<div class="content">{@render details(content)}</div>
		{/if}
		{#if content.link && appLink(content.link.url)}
			<a class="box-link" href={content.link.url} target="_blank" rel="noopener"
				>{localText(content.link.text)}</a
			>
		{/if}
	{/if}
</li>

<style>
	.widget {
		--w-bg: var(--surface-1);
		--w-ink: var(--text-strong);
		--w-sub: var(--text-muted);
		--w-line: var(--line);
		--w-accent: var(--accent-strong);
		--w-hover: color-mix(in srgb, var(--w-ink) 6%, transparent);

		container-type: inline-size;
		position: relative;
		display: flex;
		flex: 1 1 148px;
		flex-direction: column;
		gap: 12px;
		box-sizing: border-box;
		min-inline-size: 0;
		padding: 12px;
		border: 1px solid var(--w-line);
		border-radius: 16px;
		background: var(--w-bg);
		color: var(--w-ink);
		font-size: 0.9rem;
		line-height: 1.6;
	}
	.widget[data-size='medium'] {
		flex-basis: 240px;
	}
	.widget[data-size='wide'] {
		flex-basis: 100%;
		padding: 16px;
	}

	/* 見出し。幅が無いときは、使った時期を名前の下へ回す。 */
	.app-head {
		display: grid;
		gap: 2px 8px;
	}
	.identity {
		display: flex;
		align-items: center;
		gap: 8px;
		min-inline-size: 0;
		color: inherit;
		text-decoration: none;
	}
	.identity img {
		flex: none;
		/* 透明地に黒のロゴが、ダークテーマで沈まないようにする。 */
		background: #fff;
		border-radius: 8px;
	}
	.app-name {
		min-inline-size: 0;
		font-size: 0.82rem;
		font-weight: 600;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	a.identity:hover .app-name,
	.box-link:hover {
		text-decoration: underline;
	}
	.external {
		display: none;
		flex: none;
		color: var(--w-sub);
	}
	time {
		padding-inline-start: 36px;
		color: var(--w-sub);
		font-size: 0.75rem;
		line-height: 1.3;
	}
	@container (min-width: 220px) {
		.app-head {
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
		}
		.external {
			display: inline-flex;
		}
		time {
			padding: 0;
		}
	}

	/* 共通の中身 */
	.content {
		display: block;
		border-radius: 8px;
		color: inherit;
		text-decoration: none;
	}
	a.content,
	a.item {
		transition: background-color 150ms;
	}
	a.content:hover,
	a.item:hover {
		background: var(--w-hover);
	}
	.widget a:focus-visible {
		outline: 2px solid var(--w-accent);
		outline-offset: 2px;
		border-radius: 8px;
	}
	.clamp {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		overflow-wrap: anywhere;
	}
	.two {
		-webkit-line-clamp: 2;
		line-clamp: 2;
	}
	.three {
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}
	.note,
	.label {
		color: var(--w-sub);
		font-size: 0.78rem;
	}
	.title {
		font-size: 1rem;
		font-weight: 600;
		line-height: 1.4;
	}
	.caption {
		margin-block-start: 4px;
		font-size: 0.82rem;
		line-height: 1.5;
	}
	.summary {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.summary-text {
		min-inline-size: 0;
	}
	.lead,
	.body {
		display: block;
	}
	.items {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.items li {
		min-inline-size: 0;
	}
	.item {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		border-radius: 8px;
		color: inherit;
		text-decoration: none;
	}
	.item-main {
		flex: 1;
		min-inline-size: 0;
	}
	.item-text {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow-wrap: anywhere;
	}
	.label,
	.count {
		flex: none;
		font-variant-numeric: tabular-nums;
		line-height: 1.85;
	}
	.item-image {
		flex: none;
		inline-size: 48px;
		block-size: 48px;
		border-radius: 8px;
		object-fit: cover;
	}
	.items.grid {
		grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr));
		gap: 4px 16px;
	}
	.grid .item-text {
		-webkit-line-clamp: 1;
		line-clamp: 1;
		word-break: break-all;
	}
	.box-link {
		align-self: flex-start;
		color: var(--w-accent);
		font-size: 0.82rem;
	}

	/* light-dark() を読めない環境では、上の標準の色のままにする。 */
	@supports (color: light-dark(#000, #fff)) {
		/* 日記帳の紙 */
		.widget[data-look='paper'] {
			--w-bg: light-dark(#fffdf5, #25231d);
			--w-ink: light-dark(#33291f, #f1e9da);
			--w-sub: light-dark(#74664f, #b5a98f);
			--w-line: light-dark(#e8dfc9, #3d392e);
			--w-accent: light-dark(#a2412f, #e8a294);
		}
		/* 質問箱 */
		.widget[data-look='letter'] {
			--w-bg: light-dark(#e6f3fb, #14222c);
			--w-ink: light-dark(#15303f, #e6f2f9);
			--w-sub: light-dark(#466170, #9db8c7);
			--w-line: light-dark(#cbe1ee, #26404f);
			--w-accent: light-dark(#9c4208, #ffac70);
		}
		/* 冒険の会話枠。元のアプリに合わせ、ライトでも夜の色にする。 */
		.widget[data-look='quest'] {
			--w-bg: #1e1c25;
			--w-ink: #f2ead8;
			--w-sub: #b3abc4;
			--w-line: #3a3646;
			--w-accent: #f2b24c;
		}
		/* レコード */
		.widget[data-look='record'] {
			--w-bg: light-dark(#eff5f0, #151817);
			--w-ink: light-dark(#17211b, #edf3ef);
			--w-sub: light-dark(#526158, #9fada5);
			--w-line: light-dark(#d6e2da, #2a302d);
			--w-accent: light-dark(#14733a, #5fd98a);
		}
		/* 単語カード */
		.widget[data-look='cards'] {
			--w-bg: light-dark(#e9eef8, #11141c);
			--w-ink: light-dark(#1d2538, #e8ecf6);
			--w-sub: light-dark(#525d77, #a0abc4);
			--w-line: light-dark(#cfd8ea, #2c3549);
			--w-accent: light-dark(#2453c4, #86a8ff);
		}
		/* スコアボード */
		.widget[data-look='scoreboard'] {
			--w-bg: light-dark(#eef5e8, #151d17);
			--w-ink: light-dark(#1d2a1f, #ecf3ea);
			--w-sub: light-dark(#4f5f4b, #a3b39f);
			--w-line: light-dark(#d2e0c8, #2a382c);
			--w-accent: light-dark(#1a6c33, #7fd08f);
		}
		/* シール帳 */
		.widget[data-look='stickers'] {
			--w-bg: light-dark(#fdeaf1, #2a1d24);
			--w-ink: light-dark(#43222f, #f9e6ed);
			--w-sub: light-dark(#7d4a59, #cfa5b4);
			--w-line: light-dark(#f2cfdb, #4a323d);
			--w-accent: light-dark(#1b6688, #8fd3f0);
		}
	}

	/* 日記帳：綴じ穴と赤い縦線、罫線 */
	.widget[data-look='paper'] {
		padding-inline-start: 48px;
	}
	[data-look='paper']::before,
	[data-look='paper']::after {
		position: absolute;
		inset-block: 12px;
		content: '';
	}
	[data-look='paper']::before {
		inset-inline-start: 12px;
		inline-size: 12px;
		background: radial-gradient(circle, var(--bg) 4px, var(--w-line) 4.5px 5.5px, transparent 6px) 0
			0 / 12px 32px space;
	}
	[data-look='paper']::after {
		inset-block: 0;
		inset-inline-start: 35px;
		border-inline-start: 1px solid color-mix(in srgb, var(--w-accent) 40%, transparent);
	}
	[data-look='paper'] .items {
		gap: 0;
	}
	[data-look='paper'] .items li {
		padding-block: 8px;
		border-block-end: 1px solid var(--w-line);
	}
	[data-look='paper'] .label {
		color: var(--w-accent);
	}
	[data-look='paper'] .item-image {
		box-sizing: border-box;
		border: 3px solid #fff;
		border-radius: 4px;
		box-shadow: 0 1px 3px rgb(0 0 0 / 25%);
		transform: rotate(2deg);
	}

	/* 質問箱：差し込み口に入っていく質問の紙と、箱の面に書いた回答 */
	[data-look='letter'] .lead {
		--w-ink: light-dark(#15303f, #1c2f3a);
		--w-sub: #466170;
		margin-inline: 12px;
		padding: 12px 16px;
		border-radius: 8px 8px 0 0;
		background: light-dark(#fff, #e9f1f5);
		color: var(--w-ink);
	}
	[data-look='letter'] .body {
		padding: 0 12px 4px;
	}
	[data-look='letter'] .body::before {
		display: block;
		block-size: 8px;
		margin: 0 -12px 12px;
		border-radius: 4px;
		background: light-dark(#1f4a61, #05090c);
		content: '';
	}
	[data-look='letter'] .box-link {
		margin-inline-start: 12px;
	}
	[data-look='letter'] .body .note {
		color: var(--w-accent);
	}

	/* 冒険：会話枠と、続きを示す三角 */
	[data-look='quest'] .content {
		position: relative;
		flex: 1;
		padding: 12px;
		border: 2px solid color-mix(in srgb, var(--w-ink) 75%, transparent);
		background: #121117;
	}
	[data-look='quest'] a.content:hover {
		background: #2a2733;
	}
	[data-look='quest'] a.content::after {
		position: absolute;
		inset-block-end: 6px;
		inset-inline-end: 8px;
		inline-size: 8px;
		block-size: 6px;
		background: var(--w-accent);
		clip-path: polygon(0 0, 100% 0, 50% 100%);
		content: '';
	}
	[data-look='quest'] .summary {
		align-items: flex-start;
	}
	[data-look='quest'] .summary :global(.avatar) {
		border: 2px solid var(--w-accent);
		border-radius: 8px;
	}
	[data-look='quest'] .title + .note {
		color: var(--w-accent);
	}

	/* レコード：ジャケットから半分出た盤 */
	.sleeve {
		position: relative;
		display: block;
		flex: none;
		inline-size: 96px;
		block-size: 64px;
	}
	.sleeve::before,
	.sleeve::after {
		position: absolute;
		inset-block: 0;
		inline-size: 64px;
		content: '';
	}
	.sleeve::before {
		inset-inline-end: 0;
		border-radius: 50%;
		background:
			radial-gradient(circle, var(--w-bg) 2px, #1db954 2.5px 11px, transparent 11.5px),
			repeating-radial-gradient(circle, #141615 0 2px, light-dark(#2c302e, #4a514d) 2.5px 3px);
	}
	.sleeve::after {
		inset-inline-start: 0;
		box-sizing: border-box;
		border: 1px solid var(--w-line);
		border-radius: 4px;
		background:
			linear-gradient(var(--w-accent), var(--w-accent)) 8px 8px / 20px 3px no-repeat,
			linear-gradient(var(--w-line), var(--w-line)) 8px 15px / 32px 3px no-repeat,
			light-dark(#fff, #232826);
	}
	[data-look='record'] .content {
		display: grid;
		gap: 12px;
	}

	/* 単語カード：重ねた束 */
	[data-look='cards'] .items {
		gap: 12px;
		padding: 0 4px 4px 0;
	}
	[data-look='cards'] .item {
		padding: 8px 12px;
		border: 1px solid var(--w-line);
		background: light-dark(#fffefb, #1c2130);
		box-shadow:
			3px 3px 0 -1px light-dark(#fffefb, #1c2130),
			3px 3px 0 var(--w-line);
	}
	[data-look='cards'] .item::before {
		flex: none;
		align-self: stretch;
		inline-size: 2px;
		border-radius: 1px;
		background: var(--w-accent);
		content: '';
	}
	[data-look='cards'] a.item:hover {
		background: light-dark(#f1f5ff, #252c40);
	}

	/* スコアボード：チーム名の下に、1番から順に縦へ並べる */
	[data-look='scoreboard'] .content {
		--w-ink: #f3f7ea;
		--w-sub: #ffd23f;
		padding: 12px;
		border: 3px solid #2f5a40;
		background: #0f2a1c;
		color: var(--w-ink);
	}
	[data-look='scoreboard'] a.content:hover {
		background: #153a27;
	}
	[data-look='scoreboard'] .items {
		gap: 4px 8px;
		margin-block-start: 8px;
		padding-block-start: 8px;
		border-block-start: 1px solid #2f5a40;
	}
	[data-look='scoreboard'] .item {
		font-size: 0.82rem;
	}
	[data-look='scoreboard'] .label {
		min-inline-size: 2.6em;
		line-height: 1.7;
	}
	@container (min-width: 240px) {
		[data-look='scoreboard'] .items {
			grid-template-rows: repeat(5, auto);
			grid-template-columns: none;
			grid-auto-flow: column;
			grid-auto-columns: minmax(0, 1fr);
		}
	}

	/* シール帳：切り抜いたシールと、空いた場所 */
	.sheet {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 12px;
		min-block-size: 64px;
		overflow: hidden;
	}
	.sheet img {
		flex: none;
		inline-size: 48px;
		block-size: 48px;
		border: 4px solid #fff;
		border-radius: 16px;
		box-shadow: 0 1px 3px rgb(0 0 0 / 25%);
		transform: rotate(-6deg);
	}
	.sheet span {
		flex: none;
		box-sizing: border-box;
		inline-size: 44px;
		block-size: 44px;
		border: 2px dashed color-mix(in srgb, var(--w-sub) 45%, transparent);
		border-radius: 50%;
	}
	.sheet span:last-child {
		border-radius: 12px;
	}

	/* 幅が余った小さいウィジェットは、絵と文字を横に並べる。 */
	@container (min-width: 220px) {
		[data-look='record'] .content {
			grid-template-columns: auto minmax(0, 1fr);
			align-items: center;
		}
	}
	@container (max-width: 160px) {
		[data-look='quest'] .summary {
			flex-direction: column;
			gap: 8px;
		}
		[data-look='quest'] .content {
			padding: 8px 8px 16px;
		}
		[data-look='paper'] .label {
			display: none;
		}
	}
</style>
