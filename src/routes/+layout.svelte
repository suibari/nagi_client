<script lang="ts">
	import { updateSignupCtaView } from '$lib/analytics/signup-cta.svelte';
	import './layout.css';
	import SidebarLeft from '$lib/components/shell/SidebarLeft.svelte';
	import SidebarRight from '$lib/components/shell/SidebarRight.svelte';
	import MobileHeader from '$lib/components/shell/MobileHeader.svelte';
	import MobileNav from '$lib/components/shell/MobileNav.svelte';
	import { consumeSignupCallback, initOAuth, session, oauthReady } from '$lib/oauth/session.svelte';
	import { trackSignupEvent } from '$lib/analytics/umami';
	import { initLocale, m, i18n } from '$lib/i18n/i18n.svelte';
	import { localizedSeoView } from '$lib/seo/localized.svelte';
	import { createNagiProfileFromBluesky, getOwnNagiProfile } from '$lib/atproto/records';
	import { registerAccount } from '$lib/api/appview';
	import { myProfile } from '$lib/profile/me.svelte';
	import { welcomeTutorial } from '$lib/onboarding/tutorial.svelte';
	import { resolvePendingOptIns } from '$lib/optin/scope-optin';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { startUnreadPolling } from '$lib/notifications/unread.svelte';
	import { startSound } from '$lib/sound/sound.svelte';
	import { interceptSiblingLinkClick } from '$lib/sso/links';
	import { handlePushNavigateMessage } from '$lib/notifications/push-navigation';
	import { waitForRefreshIdle } from '$lib/oauth/refresh-inflight';
	import AnnouncementBar from '$lib/components/AnnouncementBar.svelte';
	import { showsAnnouncements } from '$lib/announcements/announcements';
	import { announcementCenter, railWidth } from '$lib/announcements/center.svelte';
	import RateLimitNotice from '$lib/components/RateLimitNotice.svelte';
	import SessionRestoreNotice from '$lib/components/SessionRestoreNotice.svelte';
	import PostFollowNotice from '$lib/components/PostFollowNotice.svelte';
	import PrivateSpaceReauthNotice from '$lib/components/PrivateSpaceReauthNotice.svelte';
	import SessionExpiryNotice from '$lib/components/SessionExpiryNotice.svelte';
	import { postFollow } from '$lib/feed/post-follow.svelte';
	import PostFab from '$lib/components/PostFab.svelte';
	import PostModal from '$lib/components/PostModal.svelte';
	import { composerHost } from '$lib/post/composer-host.svelte';
	import { defaultScopeForPath } from '$lib/post/scope';
	import { mutes } from '$lib/mute/mutes.svelte';
	import {
		refreshPushState,
		refreshPushWithCapability,
		syncPushLocale,
	} from '$lib/notifications/push.svelte';
	import { languagePreferences } from '$lib/i18n/languagePreferences.svelte';
	import { postTranslations } from '$lib/i18n/postTranslations.svelte';
	import { privateList } from '$lib/private-list/private-list.svelte';
	import { privateStorage } from '$lib/private-space/state.svelte';
	import { loadPrivateStorage, startPrivateSpaceHandOff } from '$lib/private-space/controller';
	import { loadReactionUsage, prepareReactionPalette } from '$lib/emoji/reactionUsage';
	import { loadFavorites, saveFavorites } from '$lib/emoji/favorites';
	import { preferences } from '$lib/preferences/preferences.svelte';
	import {
		preferencesReady,
		startNewUserFeedTabs,
		syncPreferences,
	} from '$lib/preferences/sync.svelte';
	import { feedTabs } from '$lib/feed-tabs/feed-tabs.svelte';
	import { tagFavorites } from '$lib/tag-favorites/tag-favorites.svelte';
	import WelcomeTutorialHost from '$lib/components/WelcomeTutorialHost.svelte';
	import HomeDigestSetupHost from '$lib/home-digest/HomeDigestSetupHost.svelte';
	import EmojiExplanationLayer from '$lib/components/EmojiExplanationLayer.svelte';
	import EmojiCardDialogHost from '$lib/components/EmojiCardDialogHost.svelte';
	import { blueskyBridgeOffer } from '$lib/bluesky-bridge/offer.svelte';
	import AnniversaryCardHost from '$lib/components/AnniversaryCardHost.svelte';
	import { bookmarks } from '$lib/bookmarks/bookmarks.svelte';
	import GuestPostModal from '$lib/components/GuestPostModal.svelte';
	import TagContextMenu from '$lib/components/TagContextMenu.svelte';
	import { guestComposerHost } from '$lib/guest-posts/composer-host.svelte';
	import { guestPosts } from '$lib/guest-posts/guest-posts.svelte';
	import { guestCardDraw } from '$lib/cards/guest-draw.svelte';
	import { cardCollections } from '$lib/cards/collection.svelte';
	import { startChronicleNotice } from '$lib/chronicle/notice';
	import { startZenkatsuNotice } from '$lib/zenkatsu/notice';
	import { startCardDrawNotice } from '$lib/cards/draw-notice.svelte';
	import { startRadioNotice } from '$lib/radio/radio.svelte';
	import { startHomeDigestNotice } from '$lib/home-digest/home-digest.svelte';
	import { startAdventNotice } from '$lib/advent/notice.svelte';
	import { startSeasonalNotice } from '$lib/seasonal/notice.svelte';
	import { startSpaceLiveNotice } from '$lib/space/live-notice';
	import { migrateLegacyStandardSite } from '$lib/standardsite/publication';

	let { children } = $props();
	$effect(() => {
		if ($oauthReady) document.documentElement.removeAttribute('data-oauth-pending');
	});
	const seo = $derived(page.data.seo);
	const seoView = $derived(
		seo
			? localizedSeoView(seo, page.url.pathname)
			: { title: m.appTitle(), description: m.appDescription() },
	);
	// サインインの動線そのものを塞がないページでは投稿ボタンを出さない。
	// ブログの執筆ページ（/write）はそれ自体が書く画面なので、ポストの入口を重ねない。
	afterNavigate(({ to }) => {
		if (to) updateSignupCtaView(to.url);
	});

	const NO_FAB = ['/login', '/onboarding', '/oauth', '/write'];
	// 未サインインの TOP はランディング。アプリの殻（ナビ・右レール・投稿ボタン）を外して全幅で見せる。
	// プリレンダ時もセッションが無いのでこちらになり、HTML にナビが混ざらない。
	const landing = $derived(page.url.pathname === '/' && !$session);
	const showPostFab = $derived(
		!landing &&
			$oauthReady &&
			!composerHost.open &&
			!guestComposerHost.open &&
			!NO_FAB.some((path) => page.url.pathname.startsWith(path)),
	);
	const defaultScope = $derived(defaultScopeForPath(page.url.pathname));
	const blogDirectory = $derived(page.route.id === '/blog');
	const blogArticle = $derived(page.route.id === '/blog/[did]/[rkey]');
	const wideMain = $derived(
		page.url.pathname === '/about' ||
			page.url.pathname === '/write' ||
			page.url.pathname.startsWith('/write/'),
	);
	const hasRail = $derived(!wideMain && !blogDirectory && !blogArticle);
	const barAnnouncement = $derived(
		showsAnnouncements(page.url.pathname) && !(hasRail && railWidth.current)
			? announcementCenter.current
			: undefined,
	);
	let checkedDid: string | undefined;
	let privateListDid: string | undefined;
	let privateStorageSession: typeof $session = null;
	let bookmarksKey: string | undefined;
	let pushSyncedDid: string | undefined;
	let preferencesDid: string | undefined;
	let guestCardClaimKey: string | undefined;
	beforeNavigate(() => {
		postTranslations.cancelPending();
		// 画面を移ったら投稿の追従は打ち切る。移った先で急に画面が動くほうが戸惑う。
		postFollow.cancel();
	});
	$effect(() => {
		postTranslations.syncPreferences(
			languagePreferences.translationLanguage,
			languagePreferences.autoTranslate,
		);
	});
	// 未サインイン中に引いた当日カードは、OAuth復元後ただちに同日の通常枠へ移す。
	// 成功するまで端末側を消さないので、通信失敗でカードが失われることはない。
	$effect(() => {
		const did = $oauthReady ? $session?.did : undefined;
		const pending = guestCardDraw.result;
		if (!did || !guestCardDraw.ready || !pending) return;
		const key = `${did}:${pending.expiresAt}`;
		if (guestCardClaimKey === key) return;
		guestCardClaimKey = key;
		void guestCardDraw
			.claim()
			.then((result) => {
				if (!result) return;
				cardCollections.applyDraw(did, result);
				void cardCollections.refresh(did);
			})
			.catch((error) => console.error('Failed to claim guest card:', error));
	});
	$effect(() => {
		const current = $session;
		if ($oauthReady) untrack(() => void announcementCenter.open(current));
	});
	$effect(() => {
		if ($oauthReady && $session) untrack(() => void mutes.load());
	});
	$effect(() => {
		const did = $session?.did;
		const key = did ? `${did}:${i18n.locale}` : undefined;
		if (!$oauthReady || bookmarksKey === key) return;
		bookmarksKey = key;
		if (did) void bookmarks.load(did, i18n.locale);
		else bookmarks.clear();
	});
	// 非公開データの保存先（PREF-04〜07）。書き込みの振り分けに使うので、サインインごとに読む。
	$effect(() => {
		const current = $session;
		if (!$oauthReady || privateStorageSession === current) return;
		privateStorageSession = current;
		privateStorage.clear();
		if (current) void loadPrivateStorage(current.did);
	});
	// ホームリストは本人だけの非公開状態。サインアウト時は同じtickで破棄し、
	// 次の利用者へ前セッションの一覧を見せない。
	$effect(() => {
		const did = $session?.did;
		if (!$oauthReady || privateListDid === did) return;
		privateListDid = did;
		if (did) void privateList.load();
		else privateList.clear();
	});
	// プッシュ購読の状態同期。ブラウザ側の PushSubscription と AppView 側の購読行という
	// 2つの真実を突き合わせる処理なので、特定のページではなくセッション確立に紐付ける。
	// 以前これを /settings/notifications の $effect に置いていたため、そのページを開くまで
	// 「端末は購読済みだがサーバーに行が無い」不整合が直らず、通知が届かない端末を
	// ユーザーが自力で見つけられなかった。ここに置くことで起動のたびに自己修復される。
	// refreshPushState() は非対応環境と多重実行を自分でガードするので呼び放しでよい。
	$effect(() => {
		const did = $oauthReady ? $session?.did : undefined;
		if (!did || pushSyncedDid === did) return;
		pushSyncedDid = did;
		void refreshPushState();
	});
	$effect(() => syncPushLocale(i18n.locale));
	// manifest は言語別に書けないので、英語表示では英語の名前の manifest を指す。
	$effect(() => {
		const href = i18n.locale === 'en' ? '/manifest.en.webmanifest' : '/manifest.webmanifest';
		const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
		if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
	});
	// 端末をまたぐ設定（既読位置・お気に入り絵文字・コンテンツ表示など）の同期。ミュートや
	// ホームリストと同じくセッション確立に紐付ける。同期できない端末（permission-set が
	// 古い等）では静かに localStorage 単独へ落ちるので、結果を待つ必要はない。
	$effect(() => {
		const did = $oauthReady ? $session?.did : undefined;
		if (preferencesDid === did) return;
		preferencesDid = did;
		void syncPreferences(did);
	});
	// よく使われるリアクションパレットは、本文表示を妨げないアイドル時間に準備する。
	// ローカル候補だけでも即時表示できるため、失敗時は次回オープン時の再試行に任せる。
	$effect(() => {
		const did = $oauthReady ? $session?.did : undefined;
		if (!did || typeof window === 'undefined') return;
		let cancelled = false;
		const prepare = () => {
			if (cancelled) return;
			// 同期の完了を待ってから読む。先に読むと、初回同期の和集合を
			// この保存で上書きしてしまう。
			void preferencesReady()
				.then(async () => {
					if (cancelled || !preferences.synced) return;
					const usage = loadReactionUsage();
					const favorites = loadFavorites();
					const cacheVersion = preferences.cacheVersion;
					const prepared = await prepareReactionPalette(did, usage, favorites);
					if (!cancelled && preferences.cacheVersion === cacheVersion)
						saveFavorites(prepared.favorites);
				})
				.catch(() => undefined);
		};
		if ('requestIdleCallback' in window) {
			const idleId = window.requestIdleCallback(prepare, { timeout: 1_500 });
			return () => {
				cancelled = true;
				window.cancelIdleCallback(idleId);
			};
		}
		const timerId = globalThis.setTimeout(prepare, 500);
		return () => {
			cancelled = true;
			globalThis.clearTimeout(timerId);
		};
	});
	onMount(() => {
		const stopUnreadPolling = startUnreadPolling();
		const stopAnnouncementClock = announcementCenter.startClock();
		const stopSound = startSound();
		const stopRadioNotice = startRadioNotice();
		const stopHomeDigestNotice = startHomeDigestNotice();
		const stopZenkatsuNotice = startZenkatsuNotice();
		const stopCardDrawNotice = startCardDrawNotice();
		const stopChronicleNotice = startChronicleNotice();
		const stopAdventNotice = startAdventNotice();
		const stopSeasonalNotice = startSeasonalNotice();
		const stopSpaceLiveNotice = startSpaceLiveNotice();
		const stopPrivateSpaceHandOff = startPrivateSpaceHandOff();
		// プリレンダリングは日本語で固定し、hydration 完了後に端末の言語設定へ追従する。
		initLocale();
		// フィードのタブ構成を localStorage から読む。プリレンダでは既定タブのままなので、
		// ここで一度読まないと、サインインしない人のカスタムが永久に反映されない
		// （サインイン後は syncPreferences が DID スコープで読み直す）。
		feedTabs.hydrate();
		tagFavorites.hydrate();
		guestCardDraw.hydrate();
		// 再サインイン（クロスポスト権限の追加同意）から戻ってきた場合の確定処理。
		void initOAuth().then(() => resolvePendingOptIns());
		void guestPosts.load();
		// 長時間開いたPC、スリープ復帰、オフライン復帰でもPush endpointを自己修復する。
		// capability経路ならOAuth refreshが一時的に失敗していても同じinstallationだけ更新できる。
		const repairPush = () => {
			if (!$session || document.visibilityState !== 'visible' || !navigator.onLine) return;
			void refreshPushWithCapability()
				.then((repaired) => (repaired ? undefined : refreshPushState()))
				.catch(() => refreshPushState());
		};
		const onVisibility = () => repairPush();
		window.addEventListener('online', repairPush);
		document.addEventListener('visibilitychange', onVisibility);
		// 通知を押したとき、SW はこの画面を読み込み直さず SPA 遷移を依頼する（AUTH-27）。
		// 読み込み直すと進行中のトークンの更新が途中で終わり、セッションを失うことがある。
		const onPushNavigate = (event: MessageEvent) => {
			handlePushNavigateMessage(
				event,
				location.origin,
				(url) => goto(url, { invalidateAll: true }),
				(url) => void waitForRefreshIdle().then(() => location.assign(url)),
			);
		};
		navigator.serviceWorker?.addEventListener('message', onPushNavigate);
		return () => {
			stopUnreadPolling?.();
			stopAnnouncementClock();
			stopSound();
			stopRadioNotice();
			stopHomeDigestNotice();
			stopZenkatsuNotice();
			stopCardDrawNotice();
			stopChronicleNotice();
			stopAdventNotice();
			stopSeasonalNotice();
			stopSpaceLiveNotice();
			stopPrivateSpaceHandOff();
			window.removeEventListener('online', repairPush);
			document.removeEventListener('visibilitychange', onVisibility);
			navigator.serviceWorker?.removeEventListener('message', onPushNavigate);
		};
	});
	$effect(() => {
		const current = $session;
		if (!$oauthReady || !current || checkedDid === current.did) return;
		const did = current.did;
		checkedDid = did;
		const signup = consumeSignupCallback(current);
		/*
		 * 利用登録を先に済ませる。AppView は登録の無いアカウントの書き込みを取り込まないので、
		 * 初回の profile や投稿より前に呼ぶ。登録済みでも毎回呼ぶのは、前回の失敗や
		 * 「全データを削除」後のサインインを取りこぼさないため（何度呼んでもよい）。
		 * 失敗しても profile の確認は続け、次の読み込みでやり直す。
		 */
		void registerAccount(current)
			.catch((error) => console.warn('Failed to register Nagi account:', error))
			.then(() => getOwnNagiProfile(current))
			.then(async (profile) => {
				/*
				 * 初回はプロフィール登録を挟まず、Bluesky のプロフィールをそのまま写して始めてもらう。
				 * 変えたくなったら設定から変えられる。まず「Nagiのはじめかた」で使ってみてもらう。
				 */
				if (!profile) {
					if ($session !== current) return;
					if (await createNagiProfileFromBluesky(current)) {
						if (signup) {
							trackSignupEvent(
								'signup_complete',
								'/oauth/callback',
								signup.ctaPageType,
								signup.authPath,
							);
						}
						myProfile.refresh();
						if ($session?.did === did) {
							blueskyBridgeOffer.start(did);
							welcomeTutorial.start(did);
							startNewUserFeedTabs(did);
						}
					}
					return;
				}
				// 移行前の standard.site 記事を、検証できる形（ユーザーごとの url）へ直す。
				// 端末ごとに一度だけ。失敗しても次のサインインでやり直すので握りつぶす。
				void migrateLegacyStandardSite().catch((error) =>
					console.warn('Failed to migrate standard.site records:', error),
				);
			})
			.catch((error) => {
				checkedDid = undefined;
				console.error('Failed to check Nagi profile:', error);
			});
	});
</script>

<svelte:head>
	<title>{seoView.title}</title>
	<meta name="description" content={seoView.description} />
	<meta name="robots" content={seo ? (seo.robots ?? 'index,follow') : 'noindex,follow'} />
	<meta property="og:title" content={seoView.title} />
	<meta property="og:description" content={seoView.description} />
	<meta
		property="og:url"
		content={seo?.canonical ?? `https://nagi.suibari.com${page.url.pathname}`}
	/>
	<meta name="twitter:title" content={seoView.title} />
	<meta name="twitter:description" content={seoView.description} />
	{#if seo}<link rel="canonical" href={seo.canonical} />{/if}
</svelte:head>

<!-- 姉妹アプリ（botたんのお部屋）宛のリンクは、クリック時に SSO チケットを取って
     遷移させる。href に埋めるとチケットが失効するため、ここで横取りする。
     取得に失敗したら href の ?did= がそのまま使われる。 -->
<svelte:document onclick={interceptSiblingLinkClick} />

{#if landing}
	<main class="landing-main"><SessionExpiryNotice landing />{@render children()}</main>
{:else}
	{#if barAnnouncement}<AnnouncementBar announcement={barAnnouncement} />{/if}
	<MobileHeader />
	<div class="shell" class:shell-wide={wideMain} class:shell-blog-directory={blogDirectory}>
		<SidebarLeft />
		<main>
			<SessionExpiryNotice /><PrivateSpaceReauthNotice />{@render children()}
		</main>
		{#if hasRail}<SidebarRight />{/if}
	</div>
	<MobileNav />
	<RateLimitNotice />
{/if}
<PostFollowNotice />
<SessionRestoreNotice />
<!-- 投稿はページごとではなくアプリ全体の1つの入口に統一する。Composer は
     PostModal の中で常時マウントしたままにする（添付画像を失わないため）。 -->
{#if showPostFab}
	<PostFab
		onclick={() => ($session ? composerHost.show(defaultScope) : guestComposerHost.show())}
	/>
{/if}
{#if $session}
	<PostModal />
	<WelcomeTutorialHost />
	<!-- おるすばんbotたんの準備（PROFILE-27）。お知らせのリンクから開く。 -->
	<HomeDigestSetupHost />
	<!-- 記念日はその日しか来ないので、どの画面にいても受け取れるよう常駐させる。 -->
	<AnniversaryCardHost />
{:else if $oauthReady}
	<GuestPostModal open={guestComposerHost.open} onclose={() => guestComposerHost.hide()} />
{/if}

<!-- 本文のハッシュタグの右クリック／長押しメニュー。どの画面のタグからも開くので常駐させる。 -->
<TagContextMenu />
<!-- 絵文字の解説（EMOJI-09）。本文とリアクションのどこからも出すので常駐させる。 -->
<EmojiExplanationLayer />
<!-- 解説から開く、えもじずかんの詳細（EMOJI-16）。 -->
<EmojiCardDialogHost />
