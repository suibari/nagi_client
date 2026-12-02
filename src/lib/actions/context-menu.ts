const LONG_PRESS_MS = 500;
const MOVE_TOLERANCE = 10;

export type ContextMenuParams = { onopen: (x: number, y: number) => void } | undefined;

/**
 * マウスは右クリック（contextmenu）、タッチとペンは長押しで onopen を呼ぶ action。
 * iOS Safari は長押しで contextmenu を出さないので、タイマーで自前に判定する（タグの長押し
 * メニューと同じ方式）。長押しで開いたあとの click は、親の選択・送信に伝えない。
 * 指を動かしたら長押しにしないので、スクロールや並べ替えのドラッグとは区別できる。
 */
export function contextMenuTrigger(node: HTMLElement, params: ContextMenuParams) {
	let current = params;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let start: { x: number; y: number } | undefined;
	let fired = false;

	const cancel = () => {
		if (timer) clearTimeout(timer);
		timer = undefined;
		start = undefined;
	};
	const contextmenu = (event: MouseEvent) => {
		if (!current) return;
		event.preventDefault();
		event.stopPropagation();
		cancel();
		current.onopen(event.clientX, event.clientY);
	};
	const pointerdown = (event: PointerEvent) => {
		if (!current || event.pointerType === 'mouse' || !event.isPrimary) return;
		cancel();
		fired = false;
		start = { x: event.clientX, y: event.clientY };
		const at = start;
		const target = current;
		timer = setTimeout(() => {
			timer = undefined;
			fired = true;
			target.onopen(at.x, at.y);
			navigator.vibrate?.(10);
		}, LONG_PRESS_MS);
	};
	const pointermove = (event: PointerEvent) => {
		if (!start) return;
		if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) cancel();
	};
	const click = (event: MouseEvent) => {
		if (!fired) return;
		fired = false;
		event.preventDefault();
		event.stopPropagation();
	};

	node.addEventListener('contextmenu', contextmenu);
	node.addEventListener('pointerdown', pointerdown);
	node.addEventListener('pointermove', pointermove);
	node.addEventListener('pointerup', cancel);
	node.addEventListener('pointercancel', cancel);
	node.addEventListener('pointerleave', cancel);
	node.addEventListener('click', click, true);
	return {
		update(next: ContextMenuParams) {
			current = next;
			if (!next) cancel();
		},
		destroy() {
			cancel();
			node.removeEventListener('contextmenu', contextmenu);
			node.removeEventListener('pointerdown', pointerdown);
			node.removeEventListener('pointermove', pointermove);
			node.removeEventListener('pointerup', cancel);
			node.removeEventListener('pointercancel', cancel);
			node.removeEventListener('pointerleave', cancel);
			node.removeEventListener('click', click, true);
		},
	};
}
