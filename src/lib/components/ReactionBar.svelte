<script lang="ts">
	import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';
	import { onDestroy, tick } from 'svelte';
	import type { ActorView, EmojiView, ReactionView } from '$lib/api/types';
	import { session } from '$lib/oauth/session.svelte';
	import {
		ReactionMigratingError,
		sendReaction,
		withdrawReaction,
	} from '$lib/private-space/reactions';
	import { playSound } from '$lib/sound/sound.svelte';
	import { postFollowNotice } from '$lib/feed/post-follow.svelte';
	import { displayEmojiName } from '$lib/atproto/bluemoji';
	import { myProfile } from '$lib/profile/me.svelte';
	import AvatarLink from './AvatarLink.svelte';
	import { m } from '$lib/i18n/i18n.svelte';
	import BluemojiMedia from './BluemojiMedia.svelte';
	import QuickEmojiPalette from './QuickEmojiPalette.svelte';
	import ReactionStamp from './ReactionStamp.svelte';
	import Icon from './shell/Icon.svelte';
	import EmojiContextMenu from './EmojiContextMenu.svelte';
	import ReportDialog from './ReportDialog.svelte';
	import { contextMenuTrigger } from '$lib/actions/context-menu';
	import { addFavorite, isFavorite, loadFavorites, removeFavorite } from '$lib/emoji/favorites';
	import { reactionChoiceKey } from '$lib/emoji/reactionUsage';
	import { visibleReactions } from '$lib/emoji/hiddenEmoji';
	let {
		uri,
		cid,
		reactions = [],
		pickerOpen = $bindable(false),
		pickerAnchor,
		ontoggled,
		onchange,
		onpickerclose,
		onloginrequired,
		showReactors = false,
		readOnly = false,
	}: {
		uri: string;
		cid: string;
		reactions?: ReactionView[];
		pickerOpen?: boolean;
		pickerAnchor?: HTMLElement;
		ontoggled?: (active: boolean) => void;
		/** 同じ投稿を複数箇所に表示するとき、楽観的な反応状態を共有する。 */
		onchange?: (reactions: ReactionView[]) => void;
		onpickerclose?: () => void;
		onloginrequired?: () => void;
		/** リアクション先の本人にだけ送信者を見せる。呼び出し元で所有者確認した場合のみ有効化する。 */
		showReactors?: boolean;
		/** 履歴など、リアクションの表示だけを許可して追加・解除をさせない場所。 */
		readOnly?: boolean;
	} = $props();
	// The appview only learns about reactions via jetstream (a few seconds behind),
	// so we keep an optimistic local copy and ignore prop-driven resets for a while
	// after a local toggle — otherwise the next feed refresh would undo the click.
	const HOLD_MS = 15_000;
	// svelte-ignore state_referenced_locally -- initial snapshot; kept in sync by the $effect below
	let local = $state<ReactionView[]>([...reactions]);
	let holdUntil = 0;
	let unavailable = $state<string[]>([]);
	let stamp = $state<
		{ id: number; emoji: string; bluemoji?: EmojiView; left: number; top: number } | undefined
	>();
	let stampId = 0;
	let stampTimer: ReturnType<typeof setTimeout> | undefined;
	const reactionButtons = new Map<string, HTMLElement>();
	function registerReactionButton(node: HTMLElement, key: string) {
		reactionButtons.set(key, node);
		return {
			update(nextKey: string) {
				if (nextKey === key) return;
				reactionButtons.delete(key);
				key = nextKey;
				reactionButtons.set(key, node);
			},
			destroy() {
				if (reactionButtons.get(key) === node) reactionButtons.delete(key);
			},
		};
	}
	onDestroy(() => {
		if (stampTimer) clearTimeout(stampTimer);
	});
	$effect(() => {
		const incoming = reactions;
		if (Date.now() >= holdUntil) local = [...incoming];
	});
	// カスタム絵文字は同じ :name: でも作者ごとに別物なので、item の URI で区別する。
	const keyOf = (reaction: ReactionView) => reaction.bluemoji?.uri ?? reaction.emoji;
	const reactedByViewer = (reaction: ReactionView) =>
		reaction.reactedByMe ||
		Boolean($session?.did && reaction.reactors.some((actor) => actor.did === $session?.did));
	const shown = $derived(visibleReactions(local));
	// EMOJI-06: リアクションの絵文字の右クリック／長押しメニュー。送り手の通報は置かない（MOD-04）。
	let menu = $state<{ reaction: ReactionView; x: number; y: number; message?: string }>();
	let reportEmoji = $state<EmojiView>();
	const menuEmoji = (reaction: ReactionView) => reaction.bluemoji ?? reaction.emoji;
	const openMenu = (reaction: ReactionView) => ({
		onopen: (x: number, y: number) => (menu = { reaction, x, y }),
	});

	function toggleMenuFavorite() {
		if (!menu) return;
		const emoji = menuEmoji(menu.reaction);
		const current = loadFavorites();
		if (isFavorite(current, emoji)) {
			removeFavorite(
				current,
				reactionChoiceKey(
					typeof emoji === 'string' ? { kind: 'unicode', emoji } : { kind: 'custom', emoji },
				),
			);
		} else if (addFavorite(current, emoji) === current) {
			// 満杯なら元の配列が返る。既存のお気に入りは落とさず、追加できないことを示す。
			menu = { ...menu, message: m.emojiFavoritesFull() };
			return;
		}
		menu = undefined;
	}

	const labelOf = (reaction: ReactionView) =>
		reaction.bluemoji ? displayEmojiName(reaction.bluemoji.name) : reaction.emoji;
	// Shift+クリックの連続リアクションを取りこぼさないよう、直列化して順に流す。
	// 早期 return で捨てると、同じ絵文字の on→off が viewerReactionUri 未確定のまま
	// 削除に入って無言で失敗する。
	let queue: Promise<void> = Promise.resolve();
	function toggle(raw: string | EmojiView, origin?: HTMLElement) {
		if (!$session) {
			if (onloginrequired) onloginrequired();
			else location.href = '/login';
			return;
		}
		queue = queue.then(() => run(raw, origin)).catch(() => undefined);
	}
	function popStamp(raw: string | EmojiView, origin?: HTMLElement) {
		const rect = (origin ?? pickerAnchor)?.getBoundingClientRect();
		const left = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
		const top = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
		stamp = {
			id: ++stampId,
			emoji: typeof raw === 'string' ? raw : raw.name,
			...(typeof raw === 'string' ? {} : { bluemoji: raw }),
			left,
			top,
		};
		if (stampTimer) clearTimeout(stampTimer);
		stampTimer = setTimeout(() => (stamp = undefined), 800);
	}
	async function run(raw: string | EmojiView, origin?: HTMLElement) {
		if (!$session) return;
		const custom = typeof raw === 'string' ? undefined : raw;
		const emoji = custom ? custom.name : (raw as string).normalize('NFC');
		const key = custom ? custom.uri : emoji;
		const existing = local.find((r) => keyOf(r) === key);
		const snapshot = local.map((r) => ({ ...r, reactors: [...r.reactors] }));
		const viewerDid = $session.did;
		const viewerOwnsSubject = uri.split('/')[2] === viewerDid;
		// 楽観表示用の自分。受け取った本人だけが送信者を見る仕様なので、
		// 他人の投稿への更新では自分のActor情報もリアクター配列へ足さない。
		const viewer = viewerOwnsSubject
			? (local.flatMap((reaction) => reaction.reactors).find((actor) => actor.did === viewerDid) ??
				(myProfile.current?.did === viewerDid
					? ({
							did: viewerDid,
							handle: myProfile.current.handle,
							displayName: myProfile.current.displayName,
							avatar: myProfile.current.avatar,
						} satisfies ActorView)
					: ({ did: viewerDid, handle: viewerDid } satisfies ActorView)))
			: undefined;
		holdUntil = Date.now() + HOLD_MS;
		try {
			if (existing && reactedByViewer(existing)) {
				const reactionUri = existing.viewerReactionUri;
				if (!reactionUri) return;
				local = local
					.map((r) =>
						keyOf(r) === key
							? {
									...r,
									reactors: r.reactors.filter((actor) => actor.did !== viewerDid),
									reactedByMe: false,
									viewerReactionUri: undefined,
								}
							: r,
					)
					.filter((r) => r.reactors.length > 0 || r.hasMoreReactors);
				onchange?.(local);
				await withdrawReaction(reactionUri);
				ontoggled?.(local.some(reactedByViewer));
			} else {
				local = existing
					? local.map((r) =>
							keyOf(r) === key
								? {
										...r,
										reactors: viewer
											? [viewer, ...r.reactors.filter((actor) => actor.did !== viewerDid)].slice(
													0,
													5,
												)
											: r.reactors,
										hasMoreReactors: r.hasMoreReactors || r.reactors.length >= 5 || undefined,
										reactedByMe: true,
									}
								: r,
						)
					: [
							...local,
							{
								emoji,
								...(custom ? { bluemoji: custom } : {}),
								reactors: viewer ? [viewer] : [],
								reactedByMe: true,
							},
						];
				onchange?.(local);
				// 新規追加では楽観描画されたリアクションボタンを待ち、その中央へ着地させる。
				// 既存ボタンの押下時も同じ基準を使い、パレットの「＋」位置へは出さない。
				await tick();
				popStamp(raw, reactionButtons.get(key) ?? origin);
				playSound('react');
				const res = await sendReaction({ uri, cid }, custom ?? emoji);
				local = local.map((r) => (keyOf(r) === key ? { ...r, viewerReactionUri: res.uri } : r));
				ontoggled?.(true);
				welcomeTutorial.markDone('reaction');
			}
		} catch (error) {
			local = snapshot;
			onchange?.(local);
			if (error instanceof ReactionMigratingError) postFollowNotice.notify(m.reactionMigrating());
		}
	}
</script>

{#if shown.length}
	<div class="reactions">
		{#each shown as reaction (keyOf(reaction))}
			<div class="reaction-group">
				{#if readOnly}<span class="reaction-emoji" use:contextMenuTrigger={openMenu(reaction)}>
						{#if reaction.bluemoji && !unavailable.includes(reaction.bluemoji.uri)}
							<BluemojiMedia
								class="reaction-image"
								emoji={reaction.bluemoji}
								onunavailable={() => (unavailable = [...unavailable, reaction.bluemoji!.uri])}
							/>
						{:else}
							{labelOf(reaction)}
						{/if}
					</span>{:else}<button
						use:contextMenuTrigger={openMenu(reaction)}
						class="reaction-emoji"
						class:active={reactedByViewer(reaction)}
						aria-pressed={reactedByViewer(reaction)}
						aria-label={m.reactWithAria({ emoji: labelOf(reaction) })}
						use:registerReactionButton={keyOf(reaction)}
						onclick={(event) => toggle(reaction.bluemoji ?? reaction.emoji, event.currentTarget)}
					>
						{#if reaction.bluemoji && !unavailable.includes(reaction.bluemoji.uri)}
							<BluemojiMedia
								class="reaction-image"
								emoji={reaction.bluemoji}
								onunavailable={() => (unavailable = [...unavailable, reaction.bluemoji!.uri])}
							/>
						{:else}
							{labelOf(reaction)}
						{/if}
					</button>{/if}
				{#if reaction.viewerReactionHidden}<span
						class="reaction-hidden-note"
						role="note"
						title={m.reactionOperatorHidden()}
						aria-label={m.reactionOperatorHidden()}><Icon name="warning" size={14} /></span
					>{/if}
				{#if showReactors && reaction.reactors.length}
					<div class="reaction-actors">
						{#each reaction.reactors as actor (actor.did)}
							<AvatarLink
								{actor}
								size="small"
								className="reaction-avatar"
								ariaLabel={m.viewProfileOfAria({
									name: actor.displayName ?? actor.handle,
								})}
								title={actor.displayName ?? actor.handle}
							/>
						{/each}
						{#if reaction.hasMoreReactors}<span
								class="reaction-more"
								aria-label={m.moreReactorsAria()}>…</span
							>{/if}
					</div>
				{/if}
			</div>
		{/each}
	</div>
{/if}

{#if !readOnly}<QuickEmojiPalette
		bind:open={pickerOpen}
		anchor={pickerAnchor}
		select={toggle}
		close={onpickerclose}
	/>{/if}

{#if stamp}
	{#key stamp.id}
		<ReactionStamp
			emoji={stamp.emoji}
			bluemoji={stamp.bluemoji}
			left={stamp.left}
			top={stamp.top}
		/>
	{/key}
{/if}

{#if menu}
	<EmojiContextMenu
		label={labelOf(menu.reaction)}
		x={menu.x}
		y={menu.y}
		favorite={isFavorite(loadFavorites(), menuEmoji(menu.reaction))}
		canReport={Boolean($session) &&
			Boolean(menu.reaction.bluemoji) &&
			menu.reaction.bluemoji?.did !== $session?.did}
		muteTarget={$session && menu.reaction.bluemoji?.did !== $session.did
			? menu.reaction.bluemoji
			: undefined}
		message={menu.message}
		onfavorite={toggleMenuFavorite}
		onreport={() => {
			if (menu?.reaction.bluemoji) reportEmoji = menu.reaction.bluemoji;
			menu = undefined;
		}}
		onclose={() => (menu = undefined)}
	/>
{/if}
{#if reportEmoji}
	<ReportDialog emoji={reportEmoji} onclose={() => (reportEmoji = undefined)} />
{/if}
