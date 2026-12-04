# Spec Delta

## MODIFIED Requirements

### Requirement: UI-10 Nagi Spaceの入口と開催中の表示

「Space」はNagi Space（`https://nagi-space.suibari.com`）を新しいタブで開き、ログイン中は閲覧者のDIDヒントを付けなければならない（MUST、AUTH-06）。ログイン中は、Nagi Spaceの公開APIで開催中のパブリックSpaceが1つ以上あると分かったときだけ、「Space」に文字バッジ「開催中」を出す。件数・ホスト・タイトルは出さない。APIに問い合わせられない、または答えが不正なときはバッジを出さない。未ログインでは問い合わせない。取得はUI-07の共通pollで、見えているタブだけで行う。左メニューとスマホのボトムシートの「Space」には、サイト共通の外部リンクの矢印を表示しなければならない（MUST）。

#### Scenario: パブリックSpaceが開催中

- **WHEN** ログイン中の利用者がNagiを開いていて、誰かがNagi SpaceでパブリックSpaceを開催している
- **THEN** 左メニューとスマホのボトムシートの「Space」に「開催中」が表示され、人数や件数は表示されない
- **AND** スマホのメニューボタンに点が付く

#### Scenario: 開催中のSpaceが無い、または確認できない

- **WHEN** 開催中のパブリックSpaceが無い、またはNagi SpaceのAPIに問い合わせられない
- **THEN** 「Space」は表示されたままで、「開催中」は表示されない

#### Scenario: Spaceを開く

- **WHEN** ログイン中の利用者が「Space」を押す
- **THEN** Nagi Spaceが新しいタブで開き、URLに閲覧者のDIDヒントが付く

#### Scenario: メニューの外部リンク表示

- **WHEN** 左メニューまたはスマホのボトムシートに「Space」が表示される
- **THEN** カスタム絵文字ページの外部リンクと同じ形の矢印が表示される
- **AND** 左メニューがアイコンだけの表示に縮んだときも矢印が見える
- **AND** 「開催中」のバッジがあるときは矢印と併記される
