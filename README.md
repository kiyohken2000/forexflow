# ForexFlow

FX市場の通貨ペア間フローを「水の循環」として可視化するSPA。

**Live:** https://forexflow.pages.dev

---

## 概要

Twelve Data APIから5分ごとに取得した為替レートの変化率 × BIS取引シェアウェイトで算出した疑似フローをCanvas 2Dアニメーションで表示する。

## 技術スタック

| 用途 | 採用 |
|------|------|
| フロントエンド | Vite + React 18 + TypeScript + Tailwind CSS v3 |
| 状態管理 | Zustand |
| 描画 | Canvas 2D API（requestAnimationFrame） |
| バックエンド | Cloudflare Workers（Cron） + Pages Functions |
| データベース | Cloudflare D1（SQLite） |
| レートソース | Twelve Data API |

## アーキテクチャ

```
Twelve Data API
    │ 5分ごと（Cron Trigger）
    ▼
Cloudflare Workers  →  D1（forexflow-db）
                              │
                    Pages Functions /api/flows
                              │ ポーリング（5分ごと）
                              ▼
                    React + Canvas 2D
```

## セットアップ

### 前提

- Node.js 20+
- yarn
- Cloudflare アカウント（`wrangler login` 済み）
- [Twelve Data](https://twelvedata.com/) APIキー（無料枠: 800リクエスト/日）

### 手順

```bash
# 1. 依存インストール
yarn install

# 2. D1データベース作成
npx wrangler d1 create forexflow-db
# → 出力された database_id を wrangler.toml と workers/rate-fetcher/wrangler.toml に記載済み

# 3. マイグレーション
npx wrangler d1 migrations apply forexflow-db --remote

# 4. APIキー登録
npx wrangler secret put TWELVE_DATA_API_KEY
# → プロンプトにAPIキーを入力

# 5. Worker デプロイ（Cronジョブ）
yarn deploy:worker

# 6. Pages デプロイ
yarn build
npx wrangler pages deploy
```

## 開発

```bash
# フロントエンド開発サーバー
yarn dev

# フルスタックローカル確認（Pages Functions + D1）
npx wrangler d1 migrations apply forexflow-db --local
npx wrangler pages dev
```

## 主要コマンド

```bash
yarn dev            # 開発サーバー起動
yarn build          # プロダクションビルド
yarn deploy:worker  # Cloudflare Worker デプロイ
```

## 機能

- **フローアニメーション** — 8通貨×28ペアをBézier曲線＋パーティクルで可視化
- **ヒートマップ** — 8×8グリッドでvolumeを色の濃淡表示（HEAT/FLOWで切替）
- **ノード選択** — クリックで特定通貨のフローを強調、2つ選択でペア強調
- **レート詳細** — ホバーでポップアップ（ミニチャート付き）
- **タイムスライダー** — 過去48スナップショットのリプレイ
- **フィルタ** — 通貨ON/OFF、主要ペアのみ、アクティブのみ
- **レスポンシブ** — デスクトップ（右サイドバー） / モバイル（ボトムドロワー）

## 対象通貨

USD / EUR / JPY / GBP / CHF / AUD / CAD / CNY
