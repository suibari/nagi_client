// 静的ソース検査は Vitest の Node 環境で実行する（interaction-motion.test.ts と同じ流儀）。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) => readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const timeline = read('./ChronicleTimeline.svelte');
const scrubber = read('./ChronicleScrubber.svelte');
const aboutPage = read('../../routes/about/+page.svelte');
const diaryPage = read('../../routes/diary/+page.svelte');
const componentsCss = read('../../routes/styles/components.css');
const baseCss = read('../../routes/styles/base.css');
const botQuoteCard = read('./BotQuoteCard.svelte');
const ja = read('../i18n/ja.ts');
const en = read('../i18n/en.ts');

describe('chronicle motion contracts', () => {
	it('基底状態を透明にしない（reduced-motion で要素ごと消える）', () => {
		// base.css が全要素へ animation: none !important を当てるので、
		// 要素側に opacity: 0 を置くと演出を切っている人には永久に見えない。
		expect(baseCss).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none !important/);
		expect(componentsCss).toMatch(/@keyframes chronicle-rise \{\s*from \{\s*opacity: 0;/);
		const revealed = /\.chronicle-revealed \{([\s\S]*?)\}/.exec(componentsCss)?.[1] ?? '';
		expect(revealed).toContain('animation: chronicle-rise');
		expect(revealed).not.toContain('opacity');
		expect(timeline).not.toMatch(/\.chronicle-item\s*\{[^}]*opacity:\s*0/s);
	});

	it('reduced-motion のときは observer を起動しない', () => {
		expect(timeline).toContain("matchMedia('(prefers-reduced-motion: reduce)').matches");
		expect(timeline).toContain('new IntersectionObserver');
	});

	it('全年を読み切ってから今（末尾）へ移る。紹介ページのサンプルでは移らない（CHRON-03）', () => {
		expect(timeline).toContain('loadAllChronicle(');
		expect(timeline).not.toContain('<InfiniteScroll');
		expect(timeline).toMatch(/async function scrollToNow\(\) \{\s*if \(showcase\) return;/);
		expect(aboutPage).toMatch(/preview=\{chronicleItems\}\s*showcase/);
	});

	it('スクラバーは節目があり、サンプルでないときだけ出す（CHRON-04）', () => {
		expect(timeline).toContain('!showcase && !loading && monthAnchors.size > 0');
		expect(scrubber).toContain('role="slider"');
		expect(scrubber).toContain('aria-valuenow');
		expect(scrubber).toContain('setPointerCapture');
		for (const key of ['Home', 'End', 'ArrowUp', 'ArrowDown'])
			expect(scrubber).toContain(`'${key}'`);
	});

	it('拡大の演出は対応ブラウザだけで、基底は読める大きさのまま（CHRON-02/05）', () => {
		const supported =
			/@supports \(animation-timeline: view\(\)\) \{([\s\S]*?)\n\t\}/.exec(timeline)?.[1] ?? '';
		// 一括指定の animation は animation-timeline を初期化するので、必ず後に書く。
		for (const name of ['chronicle-year-focus', 'chronicle-title-focus']) {
			const rule = new RegExp(`animation: ${name}[^;]*;\\s*animation-timeline: view\\(\\);`);
			expect(supported).toMatch(rule);
		}
		const yearBase = /\.chronicle-year-num \{([\s\S]*?)\}/.exec(timeline)?.[1] ?? '';
		const titleBase = /\.chronicle-title \{([\s\S]*?)\}/.exec(timeline)?.[1] ?? '';
		for (const base of [yearBase, titleBase]) {
			expect(base).not.toMatch(/transform:\s*scale/);
			expect(base).not.toMatch(/opacity:\s*0/);
		}
		// 拡大で行の高さを動かさない。font-size はアニメーションさせない。
		expect(timeline).not.toMatch(/@keyframes chronicle-(year|title)-focus[\s\S]*?font-size/);
	});

	it('そのころ世の中では、はまとめに付く一行として描く（独立した節目にしない）', () => {
		// 「8/19 まとめ ＋ その下にこの頃の世間の出来事」という読ませ方。
		// 月まとめのニュースだけは大きなニュースカードにしない。
		const attached = /{#if isAttachedNews\(event\)}([\s\S]*?){:else}/.exec(timeline)?.[1] ?? '';
		expect(timeline).toContain('isAttachedNews(event)');
		expect(attached).toContain('chronicle-aside');
		expect(attached).not.toContain('NewsCard');
		expect(timeline).toContain('<NewsCard news={event.news} embedded />');
	});

	it('過去の1枚を見返すのに祝わせない（CardDetailDialog へ draw を渡さない）', () => {
		const dialog = /<CardDetailDialog[^/]*\/>/.exec(timeline)?.[0] ?? '';
		expect(dialog).toContain('initial={opened}');
		expect(dialog).not.toContain('draw');
		// 紙吹雪は「いま受け取る」ための演出。年表は静かに読ませる。
		expect(timeline).not.toContain('Confetti');
	});

	it('?date= のディープリンクは年表を開かない', () => {
		// 通知からの /diary?date=YYYY-MM-DD はその日の日記を開く導線。
		// 日付を持てる月間アクティビティだけが ?date= と両立する。
		expect(diaryPage).toMatch(/requested === 'chronicle' && !urlDate/);
	});

	it('新しい文言は ja と en の両方にある', () => {
		for (const key of [
			'diaryTabActivity',
			'diaryTabChronicle',
			'activityMonthPrev',
			'activityMonthSummary',
			'activityLegendMedian',
			'notifChronicleSuffix',
			'diaryTabsAria',
			'chronicleTitle',
			'chronicleAbout',
			'chronicleEmpty',
			'chronicleFetchFailed',
			'chronicleOpenDiary',
			'chronicleYearAria',
			'chronicleScrubberAria',
			'chronicleScrubberNow',
			'chronicleYearValue',
			'chronicleKindNagiJoined',
			'chronicleKindBotMet',
			'chronicleKindFirstCardUr',
			'chronicleKindFirstCardAar',
			'chronicleKindAnniversaryCard',
			'chronicleKindNewsContext',
			'chronicleKindHighlight',
		]) {
			expect(ja, `ja.${key}`).toContain(`${key}:`);
			expect(en, `en.${key}`).toContain(`${key}:`);
		}
	});

	it('見出しは「〜の日記」。その人のための1冊として読ませる', () => {
		expect(timeline).toContain('m.chronicleTitle({ name: displayName })');
		// 名前が取れないうちも空にせず、節目だけ先に見せる。
		expect(timeline).toContain('m.diaryTabChronicle()');
	});

	it('年表のひとことは botたんの言葉なので吹き出しで出す', () => {
		expect(timeline).toContain('class="bubble chronicle-detail"');
	});

	it('年表のニュースは記事の原題をそのまま出す（botたんの言い換えを使わない）', () => {
		// 言い換えを焼き付けると、記事の編集とずれるうえ字数超過や揺れも抱え込む。
		expect(timeline).toContain('「{event.news?.title}」');
	});

	it('引用ニュース・ラジオの botたんコメントは通常の引用と同じ位置に素のテキストで出す', () => {
		// 吹き出しにすると親の吹き出しと同色で枠が見えず、余白だけが残って本文が奥まって見える。
		expect(botQuoteCard).toContain('<p class="bot-comment">');
		expect(botQuoteCard).not.toContain('bubble');
	});

	it('固定文言の kind ラベルはサーバではなく i18n から引く', () => {
		// サーバで ja/en を作ると、その行を作った時点の言語で固まる。
		expect(timeline).toContain('m.chronicleKindNagiJoined()');
		expect(timeline).toContain('chronicleEventLabel(event, i18n.locale, labels)');
	});
});
