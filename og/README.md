# OGカードの描画サービス（nagi-og）

Nagiの共有画像（profile・post・advent・wrapped・omikuji の5種のカード）を描くサービスです。Zorin（suibari-zorin）の systemd のユーザーユニットとして動かし、Cloudflare Tunnel の `https://nagi-og.suibari.com` で公開します。要件は [SEO-19](../openspec/specs/seo-deployment/spec.md#seo-19)、判断の理由は [seo-deployment の設計 D11](../openspec/specs/seo-deployment/design.md) にあります。

```text
Bluesky などのクローラー
  → https://nagi.suibari.com/profile/<did>/card.png（vercel.json の rewrite）
  → Vercel の api/profile-card（api/_og-relay.ts：鍵を付けて中継、5秒で既定画像へ）
  → https://nagi-og.suibari.com/api/og/profile-card（Cloudflare Tunnel）
  → Zorin 127.0.0.1:8790（このサービス：待ち16件、同時2枚、4.5秒で503）
  → worker_threads で og/cards/*.tsx を実行（データは https://nagi-api.suibari.com から取得）
```

- カードのコードは `og/cards/` にあり、Vercel の関数だったときと同じ `@vercel/og` 1.0.1 で描きます。描画の結果は変わりません。
- `X-Nagi-OG-Key` ヘッダーに鍵が無い要求は描かず、403 を返します。
- 混雑・時間切れ・失敗のときは `no-store` の 503 を返します。既定の画像（`/nagi_ogp.jpg`）への切り替えは前段が行います。
- `GET /healthz` は鍵なしで `ok` を返します。`GET /stats` は鍵が要り、件数と描画時間（直近500件の p50・p90）を返します。
- ログは journald に 1 要求 1 行の JSON で出ます。カード名・状態・待ち時間・描画時間だけで、DID などの問い合わせ内容は残しません。

## 手元で動かす

```sh
npm ci                 # リポジトリ直下（@vercel/og・react・typescript）
npm ci --prefix og     # @types/node
npm run --prefix og build
NAGI_OG_KEY=$(openssl rand -hex 24) NAGI_OG_PORT=8791 node og/dist/og/main.js
```

型チェックは `npm run check:og`、テストはリポジトリ直下の `npx vitest run og api` です。

## Zorin への設置（オーナーの操作）

1. **鍵を作る。** `openssl rand -hex 24` の値を控えます（48文字）。Vercel にも同じ値を入れます。
2. **チェックアウトとビルド。**
   ```sh
   mkdir -p ~/services
   git clone https://github.com/suibari/nagi_client.git ~/services/nagi-og
   ~/services/nagi-og/og/deploy/update.sh main   # 初回はユニットが無いので restart で失敗してよい
   ```
   PRをマージする前に確かめるときは、`main` の代わりにブランチ名を渡します。
3. **環境変数とユニットを置く。**
   ```sh
   mkdir -p ~/.config/nagi-og
   cp ~/services/nagi-og/og/deploy/env.example ~/.config/nagi-og/env
   chmod 600 ~/.config/nagi-og/env   # NAGI_OG_KEY= に 1. の値を書く
   cp ~/services/nagi-og/og/deploy/nagi-og.service ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now nagi-og
   curl -s http://127.0.0.1:8790/healthz   # ok
   ```
   ユーザーユニットは linger が有効なので、ログインしていなくても動きます（`loginctl show-user suibari -p Linger` が `yes`）。
4. **Cloudflare Tunnel にホスト名を足す。** `/etc/cloudflared/config.yml` の `ingress` の、最後の `- service: http_status:404` の前に次を足します。
   ```yaml
   - hostname: nagi-og.suibari.com
     path: ^/(api/og/[a-z-]+|healthz|stats)$
     service: http://127.0.0.1:8790
   - hostname: nagi-og.suibari.com
     service: http_status:404
   ```
   ```sh
   sudo cloudflared --config /etc/cloudflared/config.yml tunnel ingress validate
   sudo cloudflared --config /etc/cloudflared/config.yml tunnel ingress rule https://nagi-og.suibari.com/api/og/profile-card
   cloudflared tunnel route dns <config.yml の tunnel> nagi-og.suibari.com
   sudo systemctl restart cloudflared   # 同じトンネルの feed・tts などが数秒切れる
   ```
5. **外から確かめる。**
   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' https://nagi-og.suibari.com/api/og/profile-card   # 403（鍵なし）
   curl -s -o ~/.cache/og-check.png -w '%{http_code} %{content_type}\n' \
     -H "X-Nagi-OG-Key: <鍵>" "https://nagi-og.suibari.com/api/og/profile-card?did=<DID>"   # 200 image/png
   ```
6. **Vercel の環境変数。** `NAGI_OG_ORIGIN=https://nagi-og.suibari.com` と `NAGI_OG_KEY=<鍵>` を Production と Preview に設定します。設定してからマージします。無いまま出すと、共有画像はすべて既定の画像になります。

## 出す順番と24時間の観察

1. 上の 1〜6 を済ませてから、PR を `develop` へマージします。nagi-dev で `node scripts/check-share-images.mjs https://nagi-dev.suibari.com` が通ることを確かめます。
2. `main` へ出します。本番で同じ点検を行い、Bluesky に投稿の URL を貼ってカードを確かめます。
3. 24時間、次を見ます。
   - `~/services/nagi-og/og/deploy/observe.sh 24h`：`timeout`・`queue_full`・`worker_error` の件数、描画時間、1分あたりの最大件数
   - `curl -s -H "X-Nagi-OG-Key: <鍵>" http://127.0.0.1:8790/stats`
   - Vercel の関数のログ：`og service returned` / `og service failed`
   - AppView の nginx ログ：描画の取得（User-Agent `node`）に 429 が出ていないか（Zorin の IP からまとめて来るため）
   - 毎日の点検（GitHub Actions の share-image-health）
   - Zorin の負荷：`systemctl --user status nagi-og` のメモリ、`uptime`
4. 次のどれかが出たら戻します。点検の失敗、`timeout`・`queue_full` が続く、AppView の 429、Zorin の他のサービスへの影響。

## 戻し方

Vercel の Deployments で、この変更の前の本番デプロイを Promote（Instant Rollback）します。コードを戻す場合は PR を revert します。Zorin のサービスは止めなくても害はありません（鍵が無い要求には描かないため）。

## 更新

Vercel の関数は中継だけなので、カードの見た目の変更は Zorin のサービスを作り直すまで反映されません。15分ごとに `main` を見て、変わっていれば作り直すタイマーを置きます（任意）。

```sh
cp ~/services/nagi-og/og/deploy/nagi-og-update.{service,timer} ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now nagi-og-update.timer
journalctl --user -u nagi-og-update   # 更新の記録
```

手で更新するときは `~/services/nagi-og/og/deploy/update.sh` を実行します。作り直しの間（数十秒）は描画が止まり、その間のカードは既定の画像になります。
