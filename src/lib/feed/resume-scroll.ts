/** 区切り線を置く高さ。上下の固定要素を除いた見えている範囲の、上からの割合（FEED-14）。 */
export const RESUME_ANCHOR_RATIO = 0.8;

/** その点で一番手前にある要素が、固定・追従している要素の中にあればその矩形を返す。 */
function coveringRect(x: number, y: number): DOMRect | undefined {
	for (
		let node = document.elementFromPoint(x, y);
		node && node !== document.documentElement;
		node = node.parentElement
	) {
		const position = getComputedStyle(node).position;
		if (position === 'fixed' || position === 'sticky') return node.getBoundingClientRect();
	}
	return undefined;
}

/**
 * 横位置 x で、画面の上端・下端に重なっている固定ヘッダーやナビを除いた縦の範囲。
 * ヘッダーは「上部ヘッダーの下にタブ」のように重なるので、端から順にたどる。
 */
export function visibleBand(x: number): { top: number; bottom: number } {
	let top = 0;
	let bottom = window.innerHeight;
	for (let i = 0; i < 4; i++) {
		const rect = coveringRect(x, top + 1);
		if (!rect || rect.bottom <= top + 1 || rect.bottom >= bottom) break;
		top = rect.bottom;
	}
	for (let i = 0; i < 4; i++) {
		const rect = coveringRect(x, bottom - 1);
		if (!rect || rect.top >= bottom - 1 || rect.top <= top) break;
		bottom = rect.top;
	}
	return { top, bottom };
}

/**
 * anchor の中心が、見えている範囲の下の方（RESUME_ANCHOR_RATIO の高さ）に来るよう、
 * スクロールの動きを挟まずに移る。途中のカードを見たことにしないため。
 */
export function revealLow(anchor: Element) {
	// 追従するヘッダーは移動先で位置が変わり得るので、移ってから測り直してもう一度合わせる。
	for (let pass = 0; pass < 2; pass++) {
		const rect = anchor.getBoundingClientRect();
		const band = visibleBand(rect.left + rect.width / 2);
		const goal = band.top + (band.bottom - band.top) * RESUME_ANCHOR_RATIO;
		const delta = rect.top + rect.height / 2 - goal;
		if (Math.abs(delta) < 1) return;
		window.scrollTo({ top: window.scrollY + delta, behavior: 'instant' });
	}
}
