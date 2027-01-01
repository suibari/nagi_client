/// <reference types="@sveltejs/kit" />
/// <reference lib="webworker" />

import { PUBLIC_APPVIEW_URL, PUBLIC_VAPID_KEY } from '$env/static/public';
import { isShareRequest, receiveShare } from '$lib/share-target/receive';
import { listPushInstallations } from '$lib/notifications/push-installation';
import { urlBase64ToUint8Array } from '$lib/notifications/push-key';
import {
	countsTowardBadge,
	pushClickTarget,
	pushNotificationBody,
	pushUrl,
} from '$lib/notifications/push-display';
import {
	pickPushClient,
	requestPushSpaNavigation,
	waitForOAuthRefreshLocks,
} from '$lib/notifications/push-navigation';

const sw = self as unknown as ServiceWorkerGlobalScope;
sw.addEventListener('fetch', (event) => {
	if (isShareRequest(event.request, sw.location.origin))
		event.respondWith(receiveShare(event.request));
});

const appviewBase = PUBLIC_APPVIEW_URL || 'http://localhost:3002';

function subscriptionInput(sub: PushSubscription) {
	const keys = sub.toJSON().keys ?? {};
	return {
		endpoint: sub.endpoint,
		keys: { p256dh: keys.p256dh ?? '', auth: keys.auth ?? '' },
	};
}

// この SW は薄く保つ。修正しても旧版が居座ると端末に届かないため、判断はできる限り
// サーバー（payload）に寄せ、ここは受け取ったものを表示するだけにする。
// skipWaiting / clients.claim は、次に不具合が見つかったときすぐ差し替えるための保険。
sw.addEventListener('install', () => sw.skipWaiting());
sw.addEventListener('activate', (event) => event.waitUntil(sw.clients.claim()));

/**
 * ⚠ この型は bsky-affirmative-bot/apps/nagi_appview/src/services/pushPayload.ts と対。
 *    別リポジトリで型を共有できないため、変更時は必ず両方を更新すること。
 *    サーバーだけ先にデプロイされる／SW だけ古いまま残る状況が普通に起きるので、
 *    すべてのフィールドは optional にして受信側でフォールバックする。
 */
interface PushPayload {
	title?: string;
	body?: string;
	type?: string;
	tag?: string;
	url?: string;
	recipientDid?: string;
	recipientHandle?: string;
}

/**
 * 通知タグを決める。tag はサーバーが通知1件ごとに一意な値を入れてくる（pushPayload.ts）。
 *
 * ⚠ payload に tag が無いときのフォールバックは必ず「一意な値」にすること。
 *    かつてここが payload.type だったため、同じ種別の通知が既存の通知を静かに置き換え、
 *    2通目以降が音もバナーも無しに消えるという障害を起こした（Notifications 仕様では
 *    同一 tag の通知は renotify なしだと再アラートされない）。
 *    フォールバックは「通知が重複して出る」側に倒す。うるさいが気づける。
 *    「消える」側に倒すと誰も気づけない。
 */
function notificationTag(payload: PushPayload): string {
	if (payload.tag) return payload.tag;
	return `${payload.type ?? 'nagi'}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function notificationBody(payload: PushPayload): Promise<string> {
	if (!payload.recipientHandle) return payload.body ?? '';
	const installations = await listPushInstallations().catch(() => []);
	return pushNotificationBody(payload, installations.length);
}

sw.addEventListener('push', (event) => {
	let payload: PushPayload = {};
	try {
		payload = event.data?.json() ?? {};
	} catch {
		payload = { body: event.data?.text() };
	}
	const title = payload.title ?? 'Nagi';
	const url = pushUrl(payload);
	event.waitUntil(
		(async () => {
			await sw.registration.showNotification(title, {
				body: await notificationBody(payload),
				icon: '/nagi_icon_trans.png',
				badge: '/nagi_icon_trans.png',
				tag: notificationTag(payload),
				// tag が万一衝突しても再アラートさせる保険。tag の指定が前提の項目なので、
				// tag を空にする変更を入れるとここも壊れる。
				renotify: true,
				data: { url, recipientDid: payload.recipientDid },
			});
			// アプリバッジを 1 増やす（未読の正確な件数はアプリ起動時に再同期される）。
			// バッジは Nagi の通知だけを数えるので、Bluesky の通知（NOTIFY-07）と、
			// 通知一覧に載らないお知らせ（NOTIFY-13）とおるすばんbotたん（NOTIFY-19）では増やさない。
			// おるすばんbotたんの Push は、このあとの nagi:push でアプリ側がまとめを取り直す。
			try {
				// @ts-expect-error setAppBadge is not yet in the SW lib types
				if (navigator.setAppBadge && countsTowardBadge(payload.type))
					// @ts-expect-error setAppBadge is not yet in the SW lib types
					await navigator.setAppBadge();
			} catch {
				// バッジ非対応環境では無視。
			}
			// 開いているタブへ知らせる。これが無いと、タブを開いたままプッシュが来ても
			// 次のポーリング（最大60秒）までナビの未読バッジが古いままになる。
			const clients = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			for (const client of clients) client.postMessage({ type: 'nagi:push' });
		})(),
	);
});

sw.addEventListener('notificationclick', (event) => {
	event.notification.close();
	const target = pushClickTarget(
		event.notification.data as { url?: string; recipientDid?: string } | undefined,
	);
	event.waitUntil(
		(async () => {
			const clients = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
			const client = pickPushClient(clients.filter((c) => 'focus' in c));
			if (!client) {
				await sw.clients.openWindow(target);
				return;
			}
			await client.focus().catch(() => {});
			// document 遷移は進行中のトークンの更新を途中で終わらせ、セッションを
			// 失わせることがある（AUTH-27）。開いている画面には SPA 遷移を依頼し、
			// 応答が無いとき（古い画面・固まった画面）だけ、更新の完了を待ってから
			// 従来の遷移に落とす。
			if (await requestPushSpaNavigation(client, target)) return;
			await waitForOAuthRefreshLocks(navigator.locks);
			if ('navigate' in client) await client.navigate(target).catch(() => {});
		})(),
	);
});

/**
 * ブラウザ側の都合（鍵のローテーション等）で購読が差し替わったときに呼ばれる。
 *
 * installation capability はDIDを変更できない端末固有の秘密なので、OAuth sessionを
 * 持たないSWからでもAppView上の同じ購読だけを更新できる。失敗時は次回アプリ起動時の
 * refreshPushState() が認証済み経路で引き受ける。
 * この分担が崩れると「端末は購読済みだがサーバーに行が無い」端末が生まれ、
 * 通知が来ないのにユーザーからは ON に見える状態になる。
 */
sw.addEventListener('pushsubscriptionchange', (event) => {
	// pushsubscriptionchange は TS の SW 型定義に含まれないので手当てする。
	const change = event as ExtendableEvent & { oldSubscription?: PushSubscription | null };
	// 古い購読の鍵を引き継ぐと、VAPID鍵の更新前の鍵で購読し直してしまう（NOTIFY-17）。
	const applicationServerKey = PUBLIC_VAPID_KEY
		? (urlBase64ToUint8Array(PUBLIC_VAPID_KEY) as BufferSource)
		: (change.oldSubscription?.options?.applicationServerKey ?? undefined);
	if (!applicationServerKey) return;
	change.waitUntil(
		(async () => {
			const sub = await sw.registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey,
			});
			// 同じ端末を購読している全アカウントの購読先を移す。
			const installations = await listPushInstallations();
			await Promise.allSettled(
				installations.map(async (installation) => {
					const response = await fetch(
						`${appviewBase}/xrpc/com.suibari.nagi.refreshPushSubscription`,
						{
							method: 'POST',
							headers: { 'content-type': 'application/json' },
							body: JSON.stringify({
								installationId: installation.installationId,
								capability: installation.capability,
								...subscriptionInput(sub),
							}),
						},
					);
					if (!response.ok)
						throw new Error(`Push installation refresh failed (${response.status})`);
				}),
			);
		})().catch(() => undefined),
	);
});
