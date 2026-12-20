import { PUBLIC_VAPID_KEY } from '$env/static/public';
import {
	ApiRequestError,
	registerPushSubscription,
	deletePushSubscription,
	refreshPushSubscription,
	deletePushInstallation,
} from '$lib/api/appview';
import { get } from 'svelte/store';
import { session } from '$lib/oauth/session.svelte';
import { i18n, type Locale } from '$lib/i18n/i18n.svelte';
import {
	clearAllPushInstallations,
	clearPushInstallation,
	createPushInstallation,
	listPushInstallations,
	loadPushInstallation,
	savePushInstallation,
	type PushInstallationCredential,
} from './push-installation';
import { subscriptionKeyMatches, urlBase64ToUint8Array } from './push-key';
import { failedPushStatus, readyPushStatus } from './push-state';
import { reportPushDiagnostic } from './push-diagnostics';
import {
	clearPushDisableRecord,
	lostSubscriptionReason,
	savePushDisableRecord,
	type PushDisableReason,
} from './push-disable-reason';
import { loadPushIntent, savePushIntent, turnOffAllPushIntents } from './push-intent';

/**
 * Web Push の購読状態と購読/解除の操作をまとめたモジュール。
 *
 * 閉じた PWA でも通知を届ける唯一の実用手段が Web Push（Service Worker の push
 * イベント）。iOS/iPadOS では 16.4+ かつ「ホーム画面に追加した standalone PWA」でしか
 * PushManager が存在しないため、非対応環境は UI 側で案内する。
 */

/** standalone（ホーム画面から起動）で動いているか。iOS の Web Push 可否判定に使う。 */
function isStandalone(): boolean {
	if (typeof window === 'undefined') return false;
	return (
		window.matchMedia?.('(display-mode: standalone)').matches ||
		// iOS Safari 独自プロパティ
		(navigator as unknown as { standalone?: boolean }).standalone === true
	);
}

/** この環境で Web Push が使えるか（SW + PushManager + Notification + VAPID鍵）。 */
export function isPushSupported(): boolean {
	if (typeof window === 'undefined') return false;
	return (
		'serviceWorker' in navigator &&
		'PushManager' in window &&
		'Notification' in window &&
		!!PUBLIC_VAPID_KEY
	);
}

/**
 * iOS で「非対応」に見えるのが standalone 未起動が原因かどうか。true のとき UI は
 * 「ホーム画面に追加して起動してください」を案内する。
 */
export function needsStandaloneForPush(): boolean {
	if (typeof window === 'undefined') return false;
	const iOS = /iP(hone|ad|od)/.test(navigator.userAgent);
	return iOS && !isStandalone() && !('PushManager' in window);
}

function subscribeBrowser(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
	return reg.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: urlBase64ToUint8Array(PUBLIC_VAPID_KEY) as BufferSource,
	});
}

function toInput(sub: PushSubscription) {
	const json = sub.toJSON();
	const keys = json.keys ?? {};
	return { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh ?? '', auth: keys.auth ?? '' } };
}

export type PushPhase = 'idle' | 'checking' | 'enabling' | 'disabling' | 'error';
export type PushRegistration = 'none' | 'checking' | 'registered' | 'repair-needed';
export type PushError =
	| 'permission-denied'
	| 'auth-required'
	| 'push-unavailable'
	| 'network'
	| 'registration-failed'
	| 'unsubscribe-failed'
	| 'key-repair-failed';

/** 鍵の違う購読を張り替えなかった、または張り替えられなかった（NOTIFY-17）。 */
class PushKeyRepairError extends Error {}

function classifyError(error: unknown, fallback: PushError): PushError {
	if (error instanceof PushKeyRepairError) return 'key-repair-failed';
	const message = error instanceof Error ? error.message : '';
	if (error instanceof ApiRequestError) {
		if (error.status === 401 || error.status === 403 || /auth|scope/i.test(error.code ?? ''))
			return 'auth-required';
		if (error.status === 503 && error.code === 'push_unavailable') return 'push-unavailable';
	}
	if (/scope|authentication/i.test(message)) return 'auth-required';
	if (
		error instanceof TypeError ||
		(typeof navigator !== 'undefined' && navigator.onLine === false)
	)
		return 'network';
	return fallback;
}

function setReady(subscribed: boolean): void {
	Object.assign(pushState, readyPushStatus(subscribed));
	pushState.error = null;
	pushState.phase = 'idle';
}

function setError(error: PushError): void {
	Object.assign(pushState, failedPushStatus(pushState.browserSubscribed));
	pushState.error = error;
	pushState.phase = 'error';
}

/**
 * リアクティブな購読状態。トグルは端末側、registeredはAppView側の状態を表す。
 * intentOn は今のアカウントがこの端末でPushを受け取りたいと記録しているか（NOTIFY-15）。
 */
export const pushState = $state({
	supported: false,
	permission: 'default' as NotificationPermission,
	intentOn: false,
	browserSubscribed: false,
	registration: 'none' as PushRegistration,
	registered: false,
	subscribed: false,
	busy: false,
	phase: 'idle' as PushPhase,
	error: null as PushError | null,
});

const REFRESH_COOLDOWN_MS = 15_000;
let refreshInFlight: Promise<void> | null = null;
let lastRefreshStartedAt = 0;

async function registerCurrentSubscription(sub: PushSubscription): Promise<void> {
	const did = get(session)?.did;
	if (!did) throw new Error('Authentication required');
	// 同じ端末のほかのアカウントの登録はそのまま残す（NOTIFY-10）。
	const installation =
		(await loadPushInstallation(did).catch(() => null)) ?? createPushInstallation(did);
	const locale = i18n.locale;
	await registerPushSubscription({ ...toInput(sub), ...installation, locale });
	await savePushInstallation(installation);
	clearPushDisableRecord();
	registeredLocale = locale;
}

/** 今のアカウントの購読を、最後にどの UI 言語で登録したか。 */
let registeredLocale: Locale | undefined;

/**
 * UI 言語が変わったら、購読している端末は今のアカウントを登録し直す（NOTIFY-12）。
 * 一度も登録していない（購読なし・未ログイン）なら何もしない。
 */
export function syncPushLocale(locale: Locale): void {
	if (!registeredLocale || registeredLocale === locale) return;
	void refreshPushState({ force: true });
}

/**
 * 現在の購読状態を読み直す。端末内に購読があれば AppView へ idempotent に再登録し、
 * 「端末だけ購読済み」の不整合を自動修復する。
 */
export function refreshPushState(options: { force?: boolean } = {}): Promise<void> {
	pushState.supported = isPushSupported();
	if (refreshInFlight) return refreshInFlight;
	if (!pushState.supported || pushState.busy) return Promise.resolve();
	if (!options.force && Date.now() - lastRefreshStartedAt < REFRESH_COOLDOWN_MS) {
		return Promise.resolve();
	}
	lastRefreshStartedAt = Date.now();
	refreshInFlight = refreshPushStateOnce().finally(() => {
		refreshInFlight = null;
	});
	return refreshInFlight;
}

async function refreshPushStateOnce(): Promise<void> {
	pushState.busy = true;
	pushState.phase = 'checking';
	pushState.registration = 'checking';
	pushState.error = null;
	pushState.permission = Notification.permission;
	const did = get(session)?.did;
	try {
		const reg = await navigator.serviceWorker.ready;
		let sub = await reg.pushManager.getSubscription();
		pushState.browserSubscribed = !!sub;
		const repairing = !sub;
		if (!sub) {
			const installations = await listPushInstallations().catch(() => []);
			if (installations.length) {
				reportPushDiagnostic({ event: 'subscription-lost', installations: installations.length });
				const reason = lostSubscriptionReason(pushState.permission);
				savePushDisableRecord(reason);
				await forgetInstallations(installations, reason);
			}
			// 修復は意思と許可だけで決める（NOTIFY-16）。端末の解除記録（NOTIFY-14）は登録の成功で消えるので条件にしない。
			pushState.intentOn = !!did && loadPushIntent(did) === 'on';
			// 許可が取り消されていたら、利用者の操作なしに許可を求めない。設定画面で案内する。
			if (!pushState.intentOn || pushState.permission !== 'granted') {
				setReady(false);
				return;
			}
			sub = await subscribeBrowser(reg);
			pushState.browserSubscribed = true;
		} else if (subscriptionKeyMatches(sub, PUBLIC_VAPID_KEY) === false) {
			// 意思をOFFにした端末は張り替えない。記録の無い端末は購読があることをONとみなす（NOTIFY-15）。
			if (did && loadPushIntent(did) === 'off') {
				pushState.intentOn = false;
				throw new PushKeyRepairError('Push intent is off');
			}
			// 張り替えの途中で購読が消えても、次の同期の自動修復（NOTIFY-16）で戻せるよう先に残す。
			if (did) savePushIntent(did, 'on');
			sub = await replaceStaleSubscription(reg, sub);
		}
		// 意思を記録する前から購読していた端末も、購読があればONの意思として引き継ぐ。
		if (did) savePushIntent(did, 'on');
		pushState.intentOn = !!did;
		await registerCurrentSubscription(sub);
		setReady(true);
		if (repairing) reportPushDiagnostic({ event: 'subscription-repaired' });
	} catch (error) {
		console.error('[push] refresh/register failed', error);
		setError(classifyError(error, 'registration-failed'));
	} finally {
		pushState.busy = false;
	}
}

/**
 * 通知許可を取り、プッシュ購読して AppView に登録する。成功で subscribed=true。
 * 許可が拒否された場合や非対応の場合は false を返す。
 */
export async function enablePush(): Promise<boolean> {
	if (!isPushSupported() || pushState.busy) return false;
	pushState.busy = true;
	pushState.phase = 'enabling';
	pushState.error = null;
	let created: PushSubscription | null = null;
	try {
		const permission = await Notification.requestPermission();
		pushState.permission = permission;
		if (permission !== 'granted') {
			setError('permission-denied');
			return false;
		}
		const reg = await navigator.serviceWorker.ready;
		const existing = await reg.pushManager.getSubscription();
		const did = get(session)?.did;
		let sub: PushSubscription;
		if (existing && subscriptionKeyMatches(existing, PUBLIC_VAPID_KEY) === false) {
			// 張り替えの途中で購読が消えても、次の同期の自動修復（NOTIFY-16）で戻せるよう先に残す。
			if (did) savePushIntent(did, 'on');
			sub = await replaceStaleSubscription(reg, existing);
		} else sub = existing ?? (created = await subscribeBrowser(reg));
		pushState.browserSubscribed = true;
		if (did) savePushIntent(did, 'on');
		pushState.intentOn = !!did;
		await registerCurrentSubscription(sub);
		setReady(true);
		reportPushDiagnostic({ event: 'subscribed', created: !existing });
		return true;
	} catch (error) {
		console.error('[push] enable failed', error);
		// ブラウザ購読は保持する。online/visibility復帰時にAppView登録を自己修復できる。
		if (created) pushState.browserSubscribed = true;
		setError(classifyError(error, 'registration-failed'));
		return false;
	} finally {
		pushState.busy = false;
	}
}

/** プッシュ購読を解除し、AppView からも削除する。 */
export async function disablePush(): Promise<void> {
	if (pushState.busy) return;
	pushState.busy = true;
	pushState.phase = 'disabling';
	pushState.error = null;
	// 解除の成否にかかわらず、明示的にOFFにした端末は自動で購読し直さない。
	turnOffAllPushIntents(get(session)?.did);
	pushState.intentOn = false;
	try {
		await removeCurrentSubscription();
		pushState.browserSubscribed = false;
		setReady(false);
	} catch (error) {
		console.error('[push] disable failed', error);
		// ローカル解除に成功していれば表示はOFFのままにする。AppView側の失効購読は
		// 次回配信の404/410でも掃除される。
		try {
			const reg = await navigator.serviceWorker.ready;
			pushState.browserSubscribed = !!(await reg.pushManager.getSubscription());
		} catch {
			pushState.browserSubscribed = false;
		}
		setError(classifyError(error, 'unsubscribe-failed'));
	} finally {
		pushState.busy = false;
	}
}

/**
 * 今と違うVAPID公開鍵で作られた購読を外し、今の鍵で購読し直す（NOTIFY-17）。
 * ほかのアカウントの登録はcapabilityで新しい購読へ移し、今のアカウントの登録は呼び出し側が行う。
 * 許可が無い端末では購読し直せないので、元の購読に触れずに失敗とする。
 */
async function replaceStaleSubscription(
	reg: ServiceWorkerRegistration,
	stale: PushSubscription,
): Promise<PushSubscription> {
	if (Notification.permission !== 'granted')
		throw new PushKeyRepairError('Notification permission is not granted');
	// 公開鍵の違う購読があるうちは subscribe が InvalidStateError で失敗するので、先に外す。
	const unsubscribed = await stale.unsubscribe().catch(() => false);
	if (!unsubscribed) throw new PushKeyRepairError('Stale push subscription could not be removed');
	pushState.browserSubscribed = false;
	let fresh: PushSubscription;
	try {
		fresh = await subscribeBrowser(reg);
	} catch (cause) {
		throw new PushKeyRepairError('Push subscription could not be recreated', { cause });
	}
	pushState.browserSubscribed = true;
	const did = get(session)?.did;
	const others = (await listPushInstallations().catch(() => [])).filter(
		(installation) => installation.recipientDid !== did,
	);
	// 移せなかったアカウントは、そのアカウントへ切り替えたときの再登録で直る（NOTIFY-03）。
	await Promise.allSettled(
		others.map((installation) => refreshPushSubscription({ ...installation, ...toInput(fresh) })),
	);
	return fresh;
}

async function forgetInstallations(
	installations: PushInstallationCredential[],
	reason: PushDisableReason,
): Promise<void> {
	await Promise.all(
		installations.map(async (installation) => {
			await deletePushInstallation(installation, reason).catch(() => undefined);
			await clearPushInstallation(installation.recipientDid).catch(() => undefined);
		}),
	);
}

/** 設定でPushを切ったとき。この端末の全アカウントの登録を解除し、ブラウザの購読も外す（NOTIFY-03）。 */
async function removeCurrentSubscription(): Promise<void> {
	if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
	const reg = await navigator.serviceWorker.ready;
	const sub = await reg.pushManager.getSubscription();
	const installations = await listPushInstallations().catch(() => []);
	const reason = 'explicit_unsubscribe';
	savePushDisableRecord(reason);
	if (!sub) {
		await forgetInstallations(installations, reason);
		await clearAllPushInstallations().catch(() => undefined);
		return;
	}

	let serverError: unknown;
	const did = get(session)?.did;
	const results = await Promise.allSettled([
		...installations.map((installation) => deletePushInstallation(installation, reason)),
		// installationを持たない旧クライアントの行は、認証済みの経路でしか消せない。
		...(did && !installations.some((item) => item.recipientDid === did)
			? [deletePushSubscription(sub.endpoint, reason)]
			: []),
	]);
	for (const result of results) if (result.status === 'rejected') serverError ??= result.reason;
	const unsubscribed = await sub.unsubscribe();
	if (!unsubscribed) throw new Error('Browser push subscription could not be removed');
	reportPushDiagnostic({ event: 'unsubscribed', trigger: 'settings' });
	await clearAllPushInstallations().catch(() => undefined);
	if (serverError) throw serverError;
}

/** Service Workerと同じcapability経路を、ブラウザ復帰時の軽量な修復にも利用する。 */
export async function refreshPushWithCapability(): Promise<boolean> {
	if (!isPushSupported()) return false;
	const did = get(session)?.did;
	if (!did) return false;
	const installation = await loadPushInstallation(did).catch(() => null);
	if (!installation) return false;
	const reg = await navigator.serviceWorker.ready;
	const sub = await reg.pushManager.getSubscription();
	// 鍵の張り替えは refreshPushState に任せる。
	if (!sub || subscriptionKeyMatches(sub, PUBLIC_VAPID_KEY) === false) return false;
	try {
		await refreshPushSubscription({ ...installation, ...toInput(sub) });
	} catch (error) {
		// AppViewはプッシュサービスの404/410で購読行のcapabilityを消す。
		if (
			error instanceof ApiRequestError &&
			error.status === 401 &&
			error.code === 'invalid_capability'
		)
			reportPushDiagnostic({ event: 'server-invalidated' });
		throw error;
	}
	pushState.browserSubscribed = true;
	setReady(true);
	return true;
}

/**
 * ログアウトするか一覧から外すアカウントの登録だけを解除する（AUTH-05・AUTH-11・NOTIFY-10）。
 * ほかのアカウントの登録が残っていればブラウザの購読は外さない。pushState を触らない下請けで、
 * 失敗しても致命的でないので握りつぶす。
 */
export async function unsubscribeAccount(
	did: string,
	reason: Extract<PushDisableReason, 'sign_out' | 'data_deletion' | 'account_removed'>,
): Promise<void> {
	try {
		if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
		const current = get(session)?.did;
		const installation = await loadPushInstallation(did).catch(() => null);
		const reg = await navigator.serviceWorker.ready;
		const sub = await reg.pushManager.getSubscription();
		if (installation) await forgetInstallations([installation], reason);
		// 旧クライアントの登録は使用中のアカウントの認証で消すので、ほかのアカウントには使えない。
		else if (sub && current === did)
			await deletePushSubscription(sub.endpoint, reason).catch(() => undefined);
		const remaining = await listPushInstallations().catch(() => []);
		// 使用中のアカウントが旧クライアントの登録だけを持つことがあるので、ログイン中は外さない。
		if (sub && !remaining.length && (!current || current === did) && (await sub.unsubscribe()))
			reportPushDiagnostic({ event: 'unsubscribed', trigger: 'account_removed' });
	} catch {
		// 未ログイン・SW未登録などは無視。
	}
}
