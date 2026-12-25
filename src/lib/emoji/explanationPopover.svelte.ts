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
	emoji: EmojiView;
	name: string;
	explanation: EmojiExplanation | null;
	/** 解説の下に添える一言（ふりかえりの回数など）。 */
	note?: string;
};

const HOVER_DELAY_MS = 200;
/** ホバーが外れてから閉じるまでの猶予。この間に吹き出しへ移れば閉じない（WCAG 1.4.13）。 */
const LEAVE_DELAY_MS = 300;
const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

class ExplanationPopover {
	current = $state<ExplanationPopoverState>();
	#request = 0;
	#owner: HTMLElement | undefined;
	#leaveTimer: ReturnType<typeof setTimeout> | undefined;
	/** 吹き出しの要素。EmojiExplanationLayer が登録する。 */
	surface: HTMLElement | undefined;
	/** 吹き出しの「くわしく見る」へフォーカスを移す。EmojiExplanationLayer が登録する。 */
	focusDetails: (() => boolean) | undefined;
	/** スクリプトで対象へフォーカスを戻している間。そのフォーカスでは出し直さない。 */
	quiet = false;

	/** 解説を引いてから出す（解説が無ければ名前だけ）。引いている間に対象が変わったら出さない。 */
	show(anchor: HTMLElement, emoji: EmojiView, note?: string) {
		if (hiddenReactionEmoji(emoji)) return;
		this.stay();
		const request = ++this.#request;
		this.#owner = anchor;
		void emojiExplanations.get(emoji.uri).then((explanation) => {
			if (request !== this.#request || this.#owner !== anchor || !anchor.isConnected) return;
			const name = `:${displayEmojiName(emoji.name)}:`;
			this.current = { anchor, emoji, name, explanation, ...(note ? { note } : {}) };
		});
	}

	/** その対象のポップオーバーを出している（または引いている）か。 */
	owns(anchor: HTMLElement) {
		return this.#owner === anchor;
	}

	/** 吹き出しの中か。 */
	contains(node: unknown) {
		return node instanceof Node && Boolean(this.surface?.contains(node));
	}

	/** ホバーが外れたら、少し待って閉じる。その間に対象か吹き出しへ戻れば stay() で取り消す。 */
	leave(anchor?: HTMLElement) {
		if (anchor && this.#owner !== anchor) return;
		this.stay();
		const owner = this.#owner;
		this.#leaveTimer = setTimeout(() => {
			this.#leaveTimer = undefined;
			// キーボードのフォーカスが対象か「くわしく見る」にある間は閉じない。
			if (this.contains(document.activeElement) || owner?.matches(':focus-visible')) return;
			if (this.#owner === owner) this.hide();
		}, LEAVE_DELAY_MS);
	}

	stay() {
		if (this.#leaveTimer) clearTimeout(this.#leaveTimer);
		this.#leaveTimer = undefined;
	}

	/** 対象へフォーカスを戻す。戻したフォーカスでは出し直さない。 */
	refocus(anchor: HTMLElement) {
		this.quiet = true;
		try {
			anchor.focus({ preventScroll: true });
		} finally {
			this.quiet = false;
		}
	}

	/** anchor を渡したら、その対象のポップオーバーのときだけ閉じる。 */
	hide(anchor?: HTMLElement) {
		if (anchor && this.#owner !== anchor) return;
		this.stay();
		this.#request++;
		this.#owner = undefined;
		this.current = undefined;
	}
}

export const explanationPopover = new ExplanationPopover();

export type EmojiExplanationParams =
	| {
			emoji: EmojiView;
			/**
			 * タッチの単タップで出し、もう一度タップで閉じる（本文の絵文字）。そのタップの click は親（投稿の遷移など）に
			 * 伝えない。リアクションはタップで付け外しし、長押しメニューが解説を出すので付けない。
			 */
			tap?: boolean;
			note?: string;
	  }
	| undefined;

/**
 * マウスのホバー・キーボードのフォーカスで解説を出す action。単タップの指定があれば、タッチの単タップでも出す。
 * 長押し・なぞり・選択中のタップはブラウザに任せ、文字の選択を妨げない。
 */
export function emojiExplanationTrigger(node: HTMLElement, params: EmojiExplanationParams) {
	let current = params;
	let hoverTimer: ReturnType<typeof setTimeout> | undefined;
	let press: { x: number; y: number; at: number; selecting: boolean } | undefined;
	let tapped = false;

	const show = () => current && explanationPopover.show(node, current.emoji, current.note);
	const hide = () => explanationPopover.hide(node);

	const pointerenter = (event: PointerEvent) => {
		if (!current || event.pointerType !== 'mouse') return;
		if (explanationPopover.owns(node)) {
			explanationPopover.stay();
			return;
		}
		hoverTimer = setTimeout(show, HOVER_DELAY_MS);
	};
	const pointerleave = (event: PointerEvent) => {
		if (hoverTimer) clearTimeout(hoverTimer);
		hoverTimer = undefined;
		// すぐには閉じず、吹き出しの「くわしく見る」へ移れるようにする。
		if (event.pointerType === 'mouse') explanationPopover.leave(node);
	};
	const pointerdown = (event: PointerEvent) => {
		tapped = false;
		press = undefined;
		// クリックで付け外しなどをするので、ホバーの表示は押したら消す。
		if (event.pointerType === 'mouse') {
			if (hoverTimer) clearTimeout(hoverTimer);
			hide();
			return;
		}
		if (!current?.tap || !event.isPrimary) return;
		// 文字を選んでいる間のタップは選択を外すためのものなので、解説は出さない。
		const selection = document.getSelection();
		press = {
			x: event.clientX,
			y: event.clientY,
			at: event.timeStamp,
			selecting: Boolean(selection && !selection.isCollapsed),
		};
	};
	const pointerup = (event: PointerEvent) => {
		const start = press;
		press = undefined;
		if (!start || start.selecting) return;
		const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE;
		// 長押しはブラウザの文字選択などに任せる。
		tapped = !moved && event.timeStamp - start.at < LONG_PRESS_MS;
	};
	const pointercancel = () => {
		press = undefined;
		tapped = false;
	};
	const click = (event: MouseEvent) => {
		if (!tapped) return;
		tapped = false;
		event.preventDefault();
		event.stopPropagation();
		if (explanationPopover.owns(node)) hide();
		else show();
	};
	// タップで付いたフォーカスでは出さない（キーボードで移ったときだけ）。
	const focus = () => {
		if (current && !explanationPopover.quiet && node.matches(':focus-visible')) show();
	};
	// 吹き出しの「くわしく見る」へ移るときは閉じない。
	const blur = (event: FocusEvent) => {
		if (!explanationPopover.contains(event.relatedTarget)) hide();
	};
	// 吹き出しは文書の末尾にあるので、出ている間の Tab は「くわしく見る」へ移す。
	const keydown = (event: KeyboardEvent) => {
		if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey)
			return;
		if (explanationPopover.current?.anchor !== node) return;
		if (explanationPopover.focusDetails?.()) event.preventDefault();
	};

	node.addEventListener('pointerenter', pointerenter);
	node.addEventListener('pointerleave', pointerleave);
	node.addEventListener('pointerdown', pointerdown);
	node.addEventListener('pointerup', pointerup);
	node.addEventListener('pointercancel', pointercancel);
	node.addEventListener('click', click, true);
	node.addEventListener('focus', focus);
	node.addEventListener('blur', blur);
	node.addEventListener('keydown', keydown);
	return {
		update(next: EmojiExplanationParams) {
			current = next;
			if (!next) hide();
		},
		destroy() {
			if (hoverTimer) clearTimeout(hoverTimer);
			hide();
			node.removeEventListener('pointerenter', pointerenter);
			node.removeEventListener('pointerleave', pointerleave);
			node.removeEventListener('pointerdown', pointerdown);
			node.removeEventListener('pointerup', pointerup);
			node.removeEventListener('pointercancel', pointercancel);
			node.removeEventListener('click', click, true);
			node.removeEventListener('focus', focus);
			node.removeEventListener('blur', blur);
			node.removeEventListener('keydown', keydown);
		},
	};
}
