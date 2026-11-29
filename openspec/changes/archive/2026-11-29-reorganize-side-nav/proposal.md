# Proposal

## Why

姉妹アプリのNagi Space（リアルタイム音声チャット、`https://nagi-space.suibari.com`）への入口がNagiのメニューに無い。誰かがパブリックSpaceを開いていても、Nagiにいる人は気づけない。一方、左メニューは項目が増えて長くなっている。たまにしか開かない「ラジオ」と季節限定の「アドカレ」が、よく使う項目と同じ並びにある。また「カードゲーム」という名前は、集める・遊ぶ・おすそわけするというページの中身を表しきれていない。

## What Changes

- ブログ・ニュースのグループに「Space」を加える。Nagi Spaceを新しいタブで開き、ログイン中は閲覧者のDIDヒントを付ける（AUTH-06）。
- ログイン中は、開催中のパブリックSpaceが1つ以上あると「Space」に文字バッジ「開催中」を出す。件数は出さない。情報はNagi Spaceに新しく加える公開API（別リポジトリ `nagi_space` のchange `add-live-public-status`）から取る。
- PCの左メニューでは「ラジオ」と「アドカレ」（12/1〜1/7）を「もっと見る」のポップアップメニューにまとめる。アドカレが未読なら「もっと見る」に点を出す。スマホのボトムシートは今までどおり全項目を並べる。
- 「カードゲーム」の表示名を「ゼンカツ」（英語 Zenkatsu）に変える。URL `/cards` とページ内のタブは変えない。

## Capabilities

### New Capabilities

### Modified Capabilities

- `ui-platform`：メニューの構成と「もっと見る」（UI-09）、Nagi Spaceの入口と開催中の表示（UI-10）の要件を加える。

## Impact

- Nagiクライアント：`src/lib/components/shell/`（nav・左メニュー・スマホメニュー・アイコン）、i18n、Spaceの開催状況を取得するpoll。
- Nagi Space：開催状況を返す公開APIをNagiのoriginにだけCORSで許可する（別リポジトリのchange）。APIが先に公開されていないと、バッジは出ないだけで、メニュー項目は動く。
- AppViewとPDSには変更も書き込みも無い。
