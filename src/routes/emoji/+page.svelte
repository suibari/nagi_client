<script lang="ts">
	import PageHeader from '$lib/components/PageHeader.svelte';
	import Button from '$lib/components/Button.svelte';
	import EmojiFavoritesEditor from '$lib/components/EmojiFavoritesEditor.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { page } from '$app/state';
	import { afterNavigate, replaceState } from '$app/navigation';
	import { session, oauthReady } from '$lib/oauth/session.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import {
		deleteBluemoji,
		displayEmojiName,
		listMyBluemoji,
		type MyEmoji,
	} from '$lib/atproto/bluemoji';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import InfiniteScroll from '$lib/components/InfiniteScroll.svelte';
	import Icon from '$lib/components/shell/Icon.svelte';
	import { decorateSiblingUrl } from '$lib/sso/links';
	import EmojiGeneratePanel from '$lib/components/EmojiGeneratePanel.svelte';
	import EmojiGuide from '$lib/components/EmojiGuide.svelte';
	import {
		emojiPageTabParam,
		resolveEmojiPageTab,
		type EmojiPageTab,
	} from '$lib/emoji/emojiPageTabs';
	import { tick } from 'svelte';

	const EMOJIAT_URL = 'https://emojiat.suibari.com/';

	const initial = resolveEmojiPageTab(page.url.searchParams.get('tab'));
	let activeTab = $state<EmojiPageTab>(initial.tab);
	/** `?tab=generate` で開いたら、一度だけ「AIでつくる」の見出しへ移る。 */
	let pendingSection = initial.section;
	let generateSection = $state<HTMLElement>();
	let emojis = $state<MyEmoji[]>([]);
	let loaded = $state(false);
	let busy = $state(false);
	let status = $state('');
	let error = $state('');
	let visibleEmojiCount = $state(60);
	/** ずかんでお気に入りを変えたら、上のお気に入りの編集を読み直す。 */
	let favoritesRevision = $state(0);

	const safeInternalReturnTo = (value: string | null) => {
		if (!value?.startsWith('/') || value.startsWith('//')) return undefined;
		try {
			const base = new URL('https://nagi.local');
			const resolved = new URL(value, base);
			if (resolved.origin !== base.origin) return undefined;
			return `${resolved.pathname}${resolved.search}${resolved.hash}`;
		} catch {
			return undefined;
		}
	};
	const returnTo = $derived(safeInternalReturnTo(page.url.searchParams.get('returnTo')));
	const tabs: { id: EmojiPageTab; label: () => string }[] = [
		{ id: 'create', label: () => m.emojiCreateTitle() },
		{ id: 'guide', label: () => m.emojiGuideTitle() },
		{ id: 'mine', label: () => m.emojiMineTitle() },
	];

	// SvelteKit は最初の表示の後でスクロール位置を戻すので、それより後に移る。
	// 未ログインでは見出しが描かれないので、ログインして描かれた時点で移る。
	let navigated = $state(false);
	afterNavigate(() => (navigated = true));
	$effect(() => {
		if (!pendingSection || !navigated || activeTab !== 'create' || !generateSection) return;
		pendingSection = undefined;
		const target = generateSection;
		void tick().then(() => target.scrollIntoView({ block: 'start' }));
	});

	function selectTab(tab: EmojiPageTab) {
		if (tab === activeTab) return;
		activeTab = tab;
		pendingSection = undefined;
		// 権限の更新などでページを離れても、戻ったときに同じタブを開けるよう URL に残す。
		const url = new URL(page.url);
		const param = emojiPageTabParam(tab);
		if (param) url.searchParams.set('tab', param);
		else url.searchParams.delete('tab');
		replaceState(url, page.state);
		// えもじあっとで保存して戻ってきたときに、新しい絵文字が並ぶようにする。
		if (tab === 'mine' && loaded) void loadEmojis().catch(() => undefined);
	}

	function handleTabKeydown(event: KeyboardEvent, tab: EmojiPageTab) {
		const index = tabs.findIndex((item) => item.id === tab);
		const next =
			event.key === 'ArrowRight'
				? (index + 1) % tabs.length
				: event.key === 'ArrowLeft'
					? (index + tabs.length - 1) % tabs.length
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? tabs.length - 1
							: -1;
		if (next < 0) return;
		event.preventDefault();
		selectTab(tabs[next].id);
		(document.getElementById(`emoji-tab-${activeTab}`) as HTMLButtonElement)?.focus();
	}
	const visibleEmojis = $derived(emojis.slice(0, visibleEmojiCount));

	const loadEmojis = async () => {
		emojis = await listMyBluemoji();
		visibleEmojiCount = Math.max(60, Math.min(visibleEmojiCount, emojis.length));
	};

	$effect(() => {
		if (!$session?.did || loaded) return;
		loadEmojis()
			.catch((cause) => (error = cause instanceof Error ? cause.message : m.emojiLoadFailed()))
			.finally(() => (loaded = true));
	});

	async function remove(emoji: MyEmoji) {
		if (busy || !confirm(m.emojiDeleteConfirm({ emoji: displayEmojiName(emoji.name) }))) return;
		busy = true;
		status = '';
		error = '';
		try {
			await deleteBluemoji(emoji.rkey);
			emojis = emojis.filter((item) => item.uri !== emoji.uri);
			status = m.emojiDeleted();
		} catch (cause) {
			error = cause instanceof Error ? cause.message : m.emojiDeleteFailed();
		} finally {
			busy = false;
		}
	}
</script>

<PageHeader title={m.emojiSettingsTitle()} description={m.emojiSettingsNote()} />
<div class="emoji-page">
	{#if returnTo}<a class="settings-back" href={returnTo}>← {m.emojiBackToSource()}</a>{/if}
	{#key favoritesRevision}<EmojiFavoritesEditor />{/key}
	<section class="emoji-custom-section" aria-label={m.emojiSettingsTitle()}>
		{#if $session || $oauthReady}
			<div class="emoji-settings-tabs" role="tablist" aria-label={m.emojiSettingsTitle()}>
				{#each tabs as tab (tab.id)}
					<button
						type="button"
						id={`emoji-tab-${tab.id}`}
						role="tab"
						aria-selected={activeTab === tab.id}
						aria-controls={`emoji-panel-${tab.id}`}
						tabindex={activeTab === tab.id ? 0 : -1}
						class:active={activeTab === tab.id}
						onkeydown={(event) => handleTabKeydown(event, tab.id)}
						onclick={() => selectTab(tab.id)}>{tab.label()}</button
					>
				{/each}
			</div>
			{#if status}<p role="status">
					{status}
					{#if returnTo}
						<a class="emoji-return" href={returnTo}>{m.emojiBackToSource()}</a>
					{/if}
				</p>{/if}
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			{#if activeTab === 'guide'}
				<div id="emoji-panel-guide" role="tabpanel" aria-labelledby="emoji-tab-guide">
					<EmojiGuide onfavoriteschange={() => favoritesRevision++} />
				</div>
			{:else if !$session}
				<!-- 未ログインでも、ずかんは見られるようにタブを出し、ほかのタブではログインを促す（EMOJI-10）。 -->
				<div
					id={`emoji-panel-${activeTab}`}
					role="tabpanel"
					aria-labelledby={`emoji-tab-${activeTab}`}
				>
					<SignedOutNotice message={m.loginRequired()} />
				</div>
			{:else if activeTab === 'create'}
				<div id="emoji-panel-create" role="tabpanel" aria-labelledby="emoji-tab-create">
					<section class="emoji-create-section" aria-labelledby="emoji-create-emojiat">
						<h2 id="emoji-create-emojiat" class="emoji-create-heading">{m.emojiatTitle()}</h2>
						<div class="emojiat-card">
							<p class="emojiat-text">{m.emojiatNote()}</p>
							<ul class="emojiat-ways">
								<li><Icon name="text" size={16} />{m.emojiatFromText()}</li>
								<li><Icon name="image" size={16} />{m.emojiatFromImage()}</li>
								<li><Icon name="edit" size={16} />{m.emojiatFromDrawing()}</li>
							</ul>
							<Button
								variant="primary"
								href={$session ? decorateSiblingUrl(EMOJIAT_URL) : EMOJIAT_URL}
								target="_blank"
								rel="noopener"
								class="emojiat-open"
							>
								<span>{m.emojiatOpen()}</span>
								<Icon name="external" size={16} />
							</Button>
						</div>
						<p class="emojiat-after">{m.emojiatAfter()}</p>
					</section>
					<section
						id="emoji-generate"
						class="emoji-create-section"
						aria-labelledby="emoji-create-ai"
						bind:this={generateSection}
					>
						<h2 id="emoji-create-ai" class="emoji-create-heading">{m.emojiGenerateTitle()}</h2>
						<EmojiGeneratePanel onregistered={loadEmojis} />
					</section>
				</div>
			{:else}
				<div id="emoji-panel-mine" role="tabpanel" aria-labelledby="emoji-tab-mine">
					{#if !loaded}
						<Spinner />
					{:else if !emojis.length}
						<p>{m.emojiMineEmpty()}</p>
					{:else}
						<div class="emoji-settings-grid">
							{#each visibleEmojis as emoji (emoji.uri)}
								<div class="emoji-settings-item" title={displayEmojiName(emoji.name)}>
									<BluemojiMedia {emoji} />
									<div class="emoji-settings-meta">
										<strong>{emoji.name}</strong>
										{#if emoji.alt}<small>{emoji.alt}</small>{/if}
										{#if emoji.operatorHidden}<small class="emoji-operator-hidden" role="note"
												>{m.emojiOperatorHiddenNote()}</small
											>{/if}
									</div>
									<button
										type="button"
										class="emoji-sort-remove"
										disabled={busy}
										aria-label={m.emojiDeleteConfirm({ emoji: displayEmojiName(emoji.name) })}
										onclick={() => remove(emoji)}
									>
										<Icon name="close" size={12} />
									</button>
								</div>
							{/each}
							<InfiniteScroll
								hasMore={visibleEmojiCount < emojis.length}
								loading={false}
								onload={() => {
									visibleEmojiCount = Math.min(emojis.length, visibleEmojiCount + 60);
								}}
							/>
						</div>
					{/if}
				</div>
			{/if}
		{/if}
	</section>
</div>
