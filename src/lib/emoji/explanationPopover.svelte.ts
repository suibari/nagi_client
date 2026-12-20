import type { EmojiView } from '$lib/api/types';
import { displayEmojiName } from '$lib/atproto/bluemoji';
import { emojiExplanations, type EmojiExplanation } from './explanations';
import { hiddenReactionEmoji } from './hiddenEmoji';

/**
 * 絵文字の解説のポップオーバー（EMOJI-09）。画面に1つだけ出す。対象が移れば差し替える。
 * 描画は EmojiExplanationLayer が行う。
 */
export type ExplanationPopoverState = {
	anchor: HTMLElement;
	name: string;
	explanation: EmojiExplanation | null;
};

const HOVER_DELAY_MS = 200;
const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

class ExplanationPopover {
	current = $state<ExplanationPopoverState>();
	#request = 0;
	#owner: HTMLElement | undefined;

	/** 解説を引いてから出す（解説が無ければ名前だけ）。引いている間に対象が変わったら出さない。 */
	show(anchor: HTMLElement, emoji: EmojiView) {
		if (hiddenReactionEmoji(emoji)) return;
		const request = ++this.#request;
		this.#owner = anchor;
		void emojiExplanations.get(emoji.uri).then((explanation) => {
			if (request !== this.#request || this.#owner !== anchor || !anchor.isConnected) return;
			this.current = { anchor, name: `:${displayEmojiName(emoji.name)}:`, explanation };
		});
	}

	/** anchor を渡したら、その対象のポップオーバーのときだけ閉じる。 */
	hide(anchor?: HTMLElement) {
		if (anchor && this.#owner !== anchor) return;
		this.#request++;
		this.#owner = undefined;
		this.current = undefined;
	}
}

export const explanationPopover = new ExplanationPopover();

export type EmojiExplanationParams =
	| {
			emoji: EmojiView;
			/** タッチの長押しで出す（本文の絵文字）。リアクションは長押しメニューが出すので付けない。 */
			longPress?: boolean;
	  }
	| undefined;

/**
 * マウスのホバー・キーボードのフォーカスで解説を出す action。長押しの指定があれば、
 * タッチの長押しでも出し、そのあとの click を親（投稿の遷移など）に伝えない。
 */
export function emojiExplanationTrigger(node: HTMLElement, params: EmojiExplanationParams) {
	let current = params;
	let hoverTimer: ReturnType<typeof setTimeout> | undefined;
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let pressStart: { x: number; y: number } | undefined;
	let pressed = false;
	let lastPointer = '';

	const show = () => current && explanationPopover.show(node, current.emoji);
	const hide = () => explanationPopover.hide(node);
	const cancelPress = () => {
		if (pressTimer) clearTimeout(pressTimer);
		pressTimer = undefined;
		pressStart = undefined;
	};

	const pointerenter = (event: PointerEvent) => {
		lastPointer = event.pointerType;
		if (!current || event.pointerType !== 'mouse') return;
		hoverTimer = setTimeout(show, HOVER_DELAY_MS);
	};
	const pointerleave = (event: PointerEvent) => {
		if (hoverTimer) clearTimeout(hoverTimer);
		hoverTimer = undefined;
		cancelPress();
		if (event.pointerType === 'mouse') hide();
	};
	const pointerdown = (event: PointerEvent) => {
		lastPointer = event.pointerType;
		// クリックで付け外しなどをするので、ホバーの表示は押したら消す。
		if (event.pointerType === 'mouse') {
			if (hoverTimer) clearTimeout(hoverTimer);
			hide();
			return;
		}
		if (!current?.longPress || !event.isPrimary) return;
		cancelPress();
		pressed = false;
		pressStart = { x: event.clientX, y: event.clientY };
		pressTimer = setTimeout(() => {
			pressTimer = undefined;
			pressed = true;
			show();
			navigator.vibrate?.(10);
		}, LONG_PRESS_MS);
	};
	const pointermove = (event: PointerEvent) => {
		if (!pressStart) return;
		if (Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > MOVE_TOLERANCE)
			cancelPress();
	};
	const click = (event: MouseEvent) => {
		if (!pressed) return;
		pressed = false;
		event.preventDefault();
		event.stopPropagation();
	};
	// Android の長押しは画像のメニューを開くので、長押しで解説を出す絵文字では止める。
	const contextmenu = (event: MouseEvent) => {
		if (current?.longPress && lastPointer && lastPointer !== 'mouse') event.preventDefault();
	};
	// タップで付いたフォーカスでは出さない（キーボードで移ったときだけ）。
	const focus = () => {
		if (current && node.matches(':focus-visible')) show();
	};

	node.addEventListener('pointerenter', pointerenter);
	node.addEventListener('pointerleave', pointerleave);
	node.addEventListener('pointerdown', pointerdown);
	node.addEventListener('pointermove', pointermove);
	node.addEventListener('pointerup', cancelPress);
	node.addEventListener('pointercancel', cancelPress);
	node.addEventListener('click', click, true);
	node.addEventListener('contextmenu', contextmenu);
	node.addEventListener('focus', focus);
	node.addEventListener('blur', hide);
	return {
		update(next: EmojiExplanationParams) {
			current = next;
			if (!next) hide();
		},
		destroy() {
			if (hoverTimer) clearTimeout(hoverTimer);
			cancelPress();
			hide();
			node.removeEventListener('pointerenter', pointerenter);
			node.removeEventListener('pointerleave', pointerleave);
			node.removeEventListener('pointerdown', pointerdown);
			node.removeEventListener('pointermove', pointermove);
			node.removeEventListener('pointerup', cancelPress);
			node.removeEventListener('pointercancel', cancelPress);
			node.removeEventListener('click', click, true);
			node.removeEventListener('contextmenu', contextmenu);
			node.removeEventListener('focus', focus);
			node.removeEventListener('blur', hide);
		},
	};
}
