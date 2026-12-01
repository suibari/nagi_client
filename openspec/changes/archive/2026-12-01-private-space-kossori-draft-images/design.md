# Design

## Context

こっそり投稿は、AppViewがPostgreSQLだけに持ち、URIは `at://<AppView>/com.suibari.nagi.post/<ランダムなrkey>` である（POST-02、FEED-06）。PDSに参照レコードが無いので画像は付けられない（POST-04）。下書きも同じ理由で画像を保存しない（POST-06）。

非公開データの保存先が自分のPDSの利用者は、本人のPDSのspace（personalspace `com.suibari.nagi.private`）に書け、AppViewはそれを取り込む（PREF-07）。spaceのレコードはblobを参照でき、参照されている間blobは消えない（`@atproto/pds` 0.6.0）。

## Decisions

### spaceのこっそり投稿もAppView発行のURIで扱う

spaceのレコードのURIは `at:space/...` で、スレッド・リアクション・通知・返信ジョブはどれも `at://` を前提にしている。こっそり投稿のURIは元から著者のDIDを含まないAppView発行のものなので、spaceのレコードのrkeyをそのまま使ってAppView発行のURIにすれば、表示・可視性・botたんの返信の仕組みをそのまま使える。AppViewは取り込み時に、spaceにあるこっそり投稿を今のこっそりと同じ経路（`applyMutation`）で作成・更新・削除する。

### botたんの返信はNagiに置く

personalspaceに書けるのは本人だけである。本人とbotたんをメンバーにしたmemberspaceにすれば両方を置けるが、利用者ごとにspaceを作ることになる。返信はbotたんの書いたもので、本人の持ち物にする必要も薄い。

### 権限が無ければ再認可を案内し、Nagiへ代わりに保存しない

space typeの宣言にコレクションを足しても、PDSはトークンの発行時に宣言を展開するので、発行済みのトークンでは新しいコレクションに書けない。代わりにNagiへ保存すると、同じ人のこっそり投稿が保存先ごとに混ざり、どちらにあるかで削除や画像の扱いが変わる。投稿の内容は残したまま再認可を案内する（AUTH-09の部品）。

### 下書きの画像は保存のたびに上げ直さない

自動保存のたびに画像を上げ直すと通信量が増える。画像のCIDはクライアントで計算できる（PDSの `uploadBlob` が返すrefと同じ値）ので、まだ上げていないCIDだけを上げる。下書きが消えて参照が無くなった画像は、PDSが消す。

### こっそり投稿の画像は扱わない

当初はこっそり投稿にも画像を付ける計画だった。実機で確かめたところ、spaceからしか参照されないblobは、PDSの公開の `com.atproto.sync.getBlob` では返らず（BlobNotFound）、本人のOAuthかspaceのcredentialでの `com.atproto.space.getBlob` でしか読めなかった。Nagiの画像はAppViewの `/api/blob` が公開の `getBlob` から返しており、botたんも公開の `getBlob` を読むので、どちらもこっそり投稿の画像を読めない。読めるようにするには、AppViewが取り込みのときに画像を控え、botたんへ内部APIで渡す仕組みが要る。それに見合わないので、こっそり投稿の画像は扱わない（2026-12-01 利用者判断）。

下書きの画像は本人のクライアントだけが読むので、本人のOAuthで `com.atproto.space.getBlob` を呼べば足りる。

## Risks / Trade-offs

- spaceからしか参照されない画像は、CIDを知っていても公開の `getBlob` では取れない。下書きの画像は本人以外に出ない。
- 移行済みの人は、こっそり投稿を初めて使うときに一度再認可が要る。
