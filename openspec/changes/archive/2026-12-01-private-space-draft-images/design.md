# Design

## Context

下書きはAppViewのPostgreSQL、または保存先が自分のPDSの利用者は本人のspace（personalspace `com.suibari.nagi.private`）に置く（PREF-07）。AppViewの下書きには参照レコードが無いので画像を保存しない（POST-06）。spaceのレコードはblobを参照でき、参照されている間blobは消えない（`@atproto/pds` 0.6.0）。

## Decisions

### 下書きの画像は保存のたびに上げ直さない

自動保存のたびに画像を上げ直すと通信量が増える。画像のCIDはクライアントで計算できる（PDSの `uploadBlob` が返すrefと同じ値）ので、まだ上げていないCIDだけを上げる。下書きが消えて参照が無くなった画像は、PDSが消す。

### 復元は本人のOAuthで space.getBlob を呼ぶ

spaceからしか参照されないblobは、PDSの公開の `com.atproto.sync.getBlob` では返らない（BlobNotFound、実機で確認）。下書きの画像を読むのは本人のクライアントだけなので、本人のOAuthで `com.atproto.space.getBlob` を呼べば足りる。AppViewは画像を配信しない。

### こっそり投稿は自分のPDSに置かない

当初はこっそり投稿もspaceに置く計画で、一度実装して通し確認まで行ったが、外した（2026-12-01 利用者判断）。

- 画像を付けられない。AppViewがspaceを読めるのは本人から預かったcredentialが有効な間だけで、他の人がスレッドを開いたときの画像配信や、後から走るbotたんの返信ではspaceの画像を読めない。
- 本人の持ち物になる利点が薄い。AppViewは表示のために中身を写し、botたんの返信はNagiに残り、移す前のこっそり投稿は移せない。
- 対応表・URIの衝突・削除の振り分けが要り、受け渡しに失敗すると投稿がスレッドに出ない。spaceのcollectionsを足すと、移行済みの人全員に再認可も要る。

## Risks / Trade-offs

- spaceからしか参照されない画像は、CIDを知っていても公開の `getBlob` では取れない。下書きの画像は本人以外に出ない。
- 保存先をNagiに戻すと、下書きの画像は戻らない（AppViewの下書きは画像を持てない）。
