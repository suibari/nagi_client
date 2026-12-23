import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	ERROR_NOTICE_COALESCE_MS,
	postFollowNotice,
	postPageHref,
	threadRootUriFromPage,
} from './post-follow.svelte';

const uri = 'at://did:plc:author/com.suibari.nagi.post/3abc';

describe('postPageHref', () => {
	it('recognizes standard.site documents without article metadata', () => {
		expect(
			postPageHref({ uri: uri.replace('com.suibari.nagi.post', 'site.standard.document') }),
		).toBe('/blog/did:plc:author/3abc');
	});
	it('opens article roots on the blog page and ordinary posts in the thread', () => {
		expect(postPageHref({ uri, article: true })).toBe('/blog/did:plc:author/3abc');
		expect(postPageHref({ uri })).toBe('/thread/did:plc:author/3abc');
		expect(postPageHref({ uri, article: true, reply: {} })).toBe('/thread/did:plc:author/3abc');
	});
});

describe('3行日記のスレッド', () => {
	const diary = 'at://did:plc:author/com.suibari.trilinesat.diary/3abc';

	it('日記はスレッドページへ印を付けて渡し、ページ側で日記の URI に戻す', () => {
		expect(postPageHref({ uri: diary })).toBe('/thread/did:plc:author/3abc?diary');
		const href = new URL(postPageHref({ uri: diary }), 'https://nagi.example');
		expect(threadRootUriFromPage('did:plc:author', '3abc', href.searchParams)).toBe(diary);
		expect(threadRootUriFromPage('did:plc:author', '3abc', new URLSearchParams())).toBe(uri);
	});
});

describe('postFollowNotice', () => {
	it('keeps a posted-with-warning message when the follow link replaces the notice', () => {
		postFollowNotice.warn('/thread/a/b', 'Blueskyには途中まで');
		postFollowNotice.show('/thread/a/b');
		expect(postFollowNotice.current).toEqual({
			href: '/thread/a/b',
			warning: 'Blueskyには途中まで',
		});
		postFollowNotice.clear();
		postFollowNotice.show('/thread/a/c');
		expect(postFollowNotice.current).toEqual({ href: '/thread/a/c' });
		postFollowNotice.clear();
	});
});

const failure = (message: string, statusLink = false) => ({ message, statusLink });

describe('postFollowNotice.notifyError（UI-25）', () => {
	afterEach(() => {
		postFollowNotice.clear();
		vi.useRealTimers();
	});

	it('閉じるまで残し、同じ失敗は60秒まとめる', () => {
		vi.useFakeTimers();
		postFollowNotice.notifyError('reaction-add:unavailable', failure('失敗1'));
		expect(postFollowNotice.current).toEqual({ ...failure('失敗1'), error: true });
		vi.advanceTimersByTime(30_000);
		expect(postFollowNotice.current).toEqual({ ...failure('失敗1'), error: true });

		postFollowNotice.clear();
		postFollowNotice.notifyError('reaction-add:unavailable', failure('失敗2'));
		expect(postFollowNotice.current).toBeUndefined();

		// 別の操作・別の分類は出す。
		postFollowNotice.notifyError('reaction-remove:unavailable', failure('取り消し'));
		expect(postFollowNotice.current?.message).toBe('取り消し');
		postFollowNotice.clear();

		vi.advanceTimersByTime(ERROR_NOTICE_COALESCE_MS - 30_000);
		postFollowNotice.notifyError('reaction-add:unavailable', failure('失敗3'));
		expect(postFollowNotice.current).toEqual({ ...failure('失敗3'), error: true });
	});

	it('稼働状況へのリンクは次の失敗や案内に残らず、次の失敗への置き換えも止めない（UI-27）', () => {
		postFollowNotice.notifyError('status-a:unavailable', failure('Nagi', true));
		expect(postFollowNotice.current).toEqual({ message: 'Nagi', statusLink: true, error: true });
		postFollowNotice.notifyError('status-b:unavailable', failure('PDS'));
		expect(postFollowNotice.current).toEqual({ message: 'PDS', statusLink: false, error: true });
		postFollowNotice.notifyError('status-c:unavailable', failure('Nagi', true));
		postFollowNotice.notify('お知らせ');
		expect(postFollowNotice.current).toEqual({ message: 'お知らせ' });
	});

	it('投稿への導線を出しているときは置き換えない', () => {
		postFollowNotice.show('/thread/a/b');
		postFollowNotice.notifyError('reaction-add:offline', failure('失敗'));
		expect(postFollowNotice.current).toEqual({ href: '/thread/a/b' });
	});
});
