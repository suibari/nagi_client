# Design

主仕様の設計は [seo-deployment D6](../../specs/seo-deployment/design.md#d6-アクセス解析にumami-cloudを加える)（Vercel Web Analyticsを外した経緯）と [D11](../../specs/seo-deployment/design.md#d11-ハッシュの無い静的ファイルに種類ごとの期間のキャッシュを付ける)（キャッシュの対象・値・除外の理由）に記す。

## 判断

- 診断の送信は `trackUmami` を直接呼ぶ。Vercelへの送信を外すと、`sendDiagnosticEvent` は `trackUmami` を包むだけになるため。
- `/compose` の文面を解析から外す処理（SEO-13）は、Vercelの `beforeSend` だけに使っていたので消す。Umamiはトラッカーの `data-exclude-search`・`data-exclude-hash` でクエリとハッシュを送らない（SEO-08、既存のテストで固定）。
- issueの提案値にフォントと音声を加えた。差し替えの頻度と扱いが画像と同じであるため。
- `.well-known/` はAndroidの `assetlinks.json` だけを対象にした。OAuthのメタデータは `.well-known/` に無く、`site.standard.publication` はAppViewへの中継だからである。
- プライバシーポリシーは、Vercelをホスティング事業者として残し、解析と診断の説明をUmamiの行へ移した。削除の対象外の項目には、Vercel Web Analyticsに残る過去の集計を加えた。
