# Design

## Context

非公開データ（ミュート・ホームリスト・ブックマーク・下書き・同期する設定）は、AppViewのXRPC（`setMute`・`putBookmark`・`putDraft`・`putPreferences` など）でAppViewのDBへ保存している。PDSのレコードにしていないのは、公開repoに置くと誰でも `listRecords` で読めるからである（PROFILE-05、design D4）。

AT ProtocolのSpaces（`@atproto/pds` 0.6.0）は、本人と本人が認めたアプリだけが読めるレコードをPDSに置ける。AppView（別リポジトリ）は次を用意している。

- `getPrivateSpaceStatus`：保存先（`appview`／`migrating`／`space`）と、移行を受け付けているか（`enabled`）。
- `beginPrivateSpaceMigration`・`exportPrivateData`：移行を始め、AppViewの行をspaceのレコードの形で返す。移行中は従来の書き込みAPIが423になる。
- `completePrivateSpaceMigration`：本人のdelegation tokenを受け取り、spaceを読み戻して照合し、一致すれば保存先を `space` にする。食い違えば件数を返す。
- `syncPrivateSpace`：delegation tokenを受け取り、spaceをAppViewのコピーへ取り込む。移行後の従来の書き込みAPIは409になる。
- `abortPrivateSpaceMigration`：保存先を `appview` に戻す。AppViewのコピーがそのまま正本になる。

AppViewはOAuthのセッションを持たないので、spaceへ書くのも、AppViewに読ませるためのdelegation tokenを取るのもクライアントである。

## Decisions

### 読み取りはAppViewのまま、書き込みだけをPDSへ切り替える

ミュートの除外やホームリストの抽出はAppViewのSQLで行っている。読み取りまでPDSへ移すと、絞り込みをクライアントへ持ってくることになり、PROFILE-05の振る舞いが変わる。AppViewはspaceから取り込んだコピーを同じテーブルに持つので、読み取りの経路は変えない。変えるのは各ストアの保存処理だけで、保存先が `space` のときはPDSへ書いてから `syncPrivateSpace` を呼ぶ。

### delegation tokenは書いた直後・開いたとき・戻ったときに渡す

AppViewがspaceを読むcredentialは、delegation token（1回限り・60秒）と引き換えにしか取れず、既定で10分で切れる。PDSからAppViewへの更新通知の登録も、credentialと同じ期限で切れる。書いた直後に渡せば、その書き込みはすぐ取り込まれる。開いたとき・見えていなかったタブに戻ったときにも渡し、ほかの端末やほかのアプリの書き込みも取り込ませる。渡すのに失敗しても、正本のPDSには書けているので保存は成功とし、次の機会に渡し直す。

### 移行はクライアントが行い、spaceの中身を書き出しと一致させる

AppViewの書き出しを、そのままspaceへ書く。やり直しでも同じ結果になるよう、書く前にspaceの既存のレコードを読み、書き出しにあるものは作成か更新、書き出しに無いものは削除として、1回200件までの `applyWrites` に分けて書く。rkeyは対象から決まる（AppViewの `rkeys.ts`）ので、同じ対象は同じレコードになる。

照合が食い違ったときの再試行は1回だけにする。2回続けて食い違うのは書き込み以外の原因（PDSの不具合、検証で弾かれるデータ）の可能性が高く、繰り返しても直らない。Nagi保存へ戻せば、AppViewのコピーがそのまま正本になるので、データは失われない。

移行中は従来の書き込みAPIが423になる。中断したまま放置すると、ほかの端末で設定を保存できない状態が続く。そのため、次にNagiを開いたときに、移行を始めてから10分以上たっても移行中のままなら、続きはせずにNagi保存へ戻す。10分待つのは、別のタブで進んでいる移行を止めないためである（移行は数百件の書き込みと照合なので、通常は数十秒で終わる）。続きをするには移行の操作をやり直せばよい（書き出しと一致させる書き方なので、途中まで書いたspaceはそのまま使える）。

### PDSの対応は、spaceの権限なしの `listSpaces` で見分ける

Spacesに対応したPDSは、spaceの権限を持たないOAuthのトークンでの `com.atproto.space.listSpaces` に、権限不足の403（`ScopeMissingError`）を返す。未対応のPDSはメソッドを知らないので、404・501、または `MethodNotImplemented`・`XRPCNotSupported` になる。これで再認可の前に対応を見分けられ、未対応の人に権限を求めずに済む。それ以外の失敗（通信エラー、5xx）は「確かめられなかった」として区別する。未対応のPDSの実際の応答は、Blueskyのホストがβ前の版で動いている2026-12-01時点では、ログインした利用者の実機で確かめる。

### spaceの権限はオプトインで、permission setに入れない

permission setに `include` すると全員に再同意が要る。クロスポストと同じオプトインの仕組み（AUTH-04、`scope-optin.ts`）に、移行のオプトインを加える。ただしクロスポストと違って、権限が要るかは端末の設定ではなくアカウントの保存先で決まる。保存先が `space` または `migrating` の人は、端末のフラグにかかわらず、次のログインでspaceの権限を要求する。

`manage=create` はspaceの作成に要る。削除（`manage=delete`）は要求しない。「Nagiに戻す」はPDSのspaceを消さないので要らない。

### PDSのspaceへの書き込みは専用の経路に閉じる

公開repoへの書き込み（`com.atproto.repo.*`）と取り違えると、非公開のデータが全世界に公開される。spaceへの書き込みは `com.atproto.space.*` だけを呼ぶ専用のモジュールに閉じ、非公開のコレクションを公開repoの書き込みへ渡せない型にする。`@atproto/api` の版はspaceのメソッドを持たないので、OAuthセッションの `fetchHandler` でXRPCを直接呼ぶ。

## Risks / Trade-offs

- PDSの運営者は中身を読める。今はNagiの運営者が読める状態なので、読める人が入れ替わる。ページで移行の前に示す（PREF-04）。
- 未対応のPDSが返すエラーの形は実装ごとに違いうる。見分けられないものは「確かめられなかった」に倒し、未対応と誤って示さない。
- spaceの宣言（lexicon）が公開・解決できないと、PDSはspaceの権限付きのトークンを発行できず、再認可が失敗する。AppView側でlexiconを公開してから入口を開く（AppViewの `NAGI_PRIVATE_SPACE_ENABLED`）。
- 移行の書き込みはPDSのレート制限（space-write-hour 5,000点）に数える。1人あたりの件数は多くても数百なので足りる。
