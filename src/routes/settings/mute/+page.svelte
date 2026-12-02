<script lang="ts">
	import { privateStorage } from '$lib/private-space/state.svelte';
	import Button from '$lib/components/Button.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import { onMount } from 'svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import { oauthReady, session } from '$lib/oauth/session.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import SignedOutNotice from '$lib/components/SignedOutNotice.svelte';
	import SettingRow from '$lib/components/SettingRow.svelte';
	import SettingsPage from '$lib/components/SettingsPage.svelte';
	import SettingsSection from '$lib/components/SettingsSection.svelte';
	import { mutes } from '$lib/mute/mutes.svelte';
	import type { ActorView, MutedContentView } from '$lib/api/types';
	import BluemojiMedia from '$lib/components/BluemojiMedia.svelte';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import TagMuteSection from '$lib/components/TagMuteSection.svelte';

	let error = $state('');
	let loading = $state(false);

	onMount(() => {
		// レイアウト側でサインイン時に読んでいるが、直リンクで来た場合に備えて自分でも確かめる。
		if ($session && !mutes.loaded) void reload();
	});
	$effect(() => {
		if ($session && $oauthReady && !mutes.loaded && !loading) void reload();
	});

	async function reload() {
		loading = true;
		error = '';
		await mutes.load();
		if (!mutes.loaded) error = m.muteLoadFailed();
		loading = false;
	}

	let unhiding = $state<string[]>([]);
	const hideKey = (item: MutedContentView) => `${item.subjectType} ${item.subject}`;

	async function unhide(item: MutedContentView) {
		error = '';
		const key = hideKey(item);
		unhiding = [...unhiding, key];
		try {
			await mutes.unmuteContent(item);
		} catch {
			error = m.muteUpdateFailed();
		} finally {
			unhiding = unhiding.filter((value) => value !== key);
		}
	}

	async function unmuteActor(actor: ActorView) {
		error = '';
		try {
			await mutes.toggleActor(actor, false);
		} catch {
			error = m.muteUpdateFailed();
		}
	}
</script>

<SettingsPage title={m.settingsMuteTitle()} description={m.muteHelp()}>
	{#if !$session && $oauthReady}
		<SignedOutNotice message={m.muteSignInRequired()} />
	{:else if $session}
		<ul class="mute-notes">
			<li>
				{privateStorage.isSpace($session?.did) ? m.mutePrivateNoteSpace() : m.mutePrivateNote()}
			</li>
			<li>{m.muteThreadNote()}</li>
			<li>{m.muteVisibleNote()}</li>
		</ul>

		{#if error}<p class="settings-error" role="alert">{error}</p>{/if}

		<SettingsSection title={m.muteUsersLegend()}>
			{#if loading && !mutes.loaded}
				<SettingRow><Spinner /></SettingRow>
			{:else if !mutes.actors.length}
				<SettingRow description={m.muteUsersEmpty()} />
			{:else}
				{#each mutes.actors as actor (actor.did)}
					<div class="setting-row has-control">
						<a class="mute-subject" href="/profile/{actor.did}">
							<Avatar {actor} size="small" />
							<span class="mute-names">
								<strong>{actor.displayName ?? actor.handle}</strong>
								<span class="muted">@{actor.handle}</span>
							</span>
						</a>
						<Button
							variant="secondary"
							size="sm"
							type="button"
							disabled={mutes.isPending(actor.did)}
							onclick={() => void unmuteActor(actor)}
						>
							{m.unmuteUser()}
						</Button>
					</div>
				{/each}
			{/if}
		</SettingsSection>

		<TagMuteSection {loading} onerror={(message) => (error = message)} />

		<!-- MOD-06: 通報時の「自分には表示しない」で保存した、投稿・リアクション・絵文字のミュート。 -->
		<SettingsSection title={m.muteContentsLegend()}>
			{#if !mutes.contents.length}
				<SettingRow description={m.muteContentsEmpty()} />
			{:else}
				{#each mutes.contents as item (hideKey(item))}
					<div class="setting-row has-control">
						<span class="mute-subject">
							{#if item.subjectType === 'emoji'}
								<span class="hide-emoji">
									{#if item.emoji}<BluemojiMedia emoji={item.emoji} />{/if}
								</span>
								<span class="mute-names">
									<strong>
										{item.emoji
											? `:${displayEmojiName(item.emoji.name)}:`
											: (item.emojiName ?? m.muteContentsEmoji())}
									</strong>
									<span class="muted">{m.muteContentsEmoji()}</span>
								</span>
							{:else if item.subjectType === 'reaction' && item.reactor}
								<Avatar actor={item.reactor} size="small" />
								<span class="mute-names">
									<strong>{item.reactor.displayName ?? item.reactor.handle}</strong>
									<span class="muted"
										>{m.muteContentsReaction({ text: item.post?.text ?? '' })}</span
									>
								</span>
							{:else}
								{#if item.post}<Avatar actor={item.post.author} size="small" />{/if}
								<span class="mute-names">
									<strong
										>{item.post?.author.displayName ??
											item.post?.author.handle ??
											m.muteContentsPost()}</strong
									>
									<span class="muted">{item.post?.text || m.muteContentsPost()}</span>
								</span>
							{/if}
						</span>
						<Button
							variant="secondary"
							size="sm"
							type="button"
							disabled={unhiding.includes(hideKey(item))}
							onclick={() => void unhide(item)}
						>
							{m.muteContentsUnmute()}
						</Button>
					</div>
				{/each}
			{/if}
		</SettingsSection>
	{/if}
</SettingsPage>

<style>
	.mute-notes {
		display: grid;
		gap: 4px;
		margin: 0;
		padding-inline-start: 1.25em;
		color: var(--text-muted);
		font-size: 0.8rem;
		line-height: 1.6;
	}
	.mute-subject {
		display: flex;
		align-items: center;
		gap: 12px;
		min-width: 0;
		color: inherit;
		text-decoration: none;
	}
	.mute-names {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.mute-names strong {
		font-weight: 500;
	}
	.mute-names > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.mute-names .muted {
		font-size: 0.8rem;
	}
	.hide-emoji {
		display: grid;
		place-items: center;
		inline-size: 32px;
		block-size: 32px;
		font-size: 1.4rem;
	}
</style>
