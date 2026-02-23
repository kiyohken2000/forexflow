# ForexFlow — 仕様書

> Claude Code向け実装仕様。Vite + React + TypeScript で構築し Cloudflare Pages にデプロイする。

---

## 概要

外国為替（FX）市場の通貨ペア間フローを「水の循環」として擬似的に可視化するSPA。  
Twelve Data APIから取得した実際の為替レートの変化率 × BIS取引シェアウェイトで算出した疑似フローを表示する。

---

## 技術スタック

| 用途 | 採用 |
|------|------|
| フレームワーク | Vite + React 18 + TypeScript |
| スタイリング | Tailwind CSS v3 |
| 状態管理 | Zustand |
| 描画 | Canvas 2D API（requestAnimationFrame） |
| パッケージマネージャ | yarn |
| データ取得（サーバー） | Twelve Data API（Workers Cron経由） |
| データ保存 | Cloudflare D1（SQLite） |
| APIサーバー | Cloudflare Pages Functions |
| Cronジョブ | Cloudflare Workers（Cron Trigger） |
| ホスティング | Cloudflare Pages |

---

## アーキテクチャ

```
[Twelve Data API]
      |
      | HTTP GET（5分毎）
      v
[Cloudflare Workers]  <-- Cron Trigger: */5 * * * *
      |
      | INSERT INTO rates
      v
[Cloudflare D1]  <-- SQLiteデータベース
      |
      | SELECT（最新2件から変化率計算）
      v
[Pages Functions: /api/flows]
      |
      | JSON レスポンス
      v
[フロントエンド: Vite + React]
      |
      | ポーリング（5分毎）
      v
[Canvas 2D アニメーション]
```

### 各コンポーネントの役割

| コンポーネント | 役割 |
|---|---|
| Workers Cron | 5分毎にTwelve Data APIからレート取得 → D1にINSERT |
| Cloudflare D1 | レート履歴を保存。直近2件から変化率を計算するために使用 |
| Pages Functions `/api/flows` | D1から最新データを取得・加工してフロントに返す |
| フロントエンド | `/api/flows` を5分毎にポーリング。Canvas上でアニメーション描画 |

---

## ディレクトリ構成

```
forexflow/
├── apps/
│   └── web/                        # Vite + React SPA
│       ├── src/
│       │   ├── components/
│       │   │   ├── ForexCanvas.tsx  # Canvas描画メイン
│       │   │   ├── Sidebar.tsx      # フロー詳細パネル
│       │   │   └── Header.tsx
│       │   ├── hooks/
│       │   │   ├── useFlowData.ts   # /api/flowsポーリング
│       │   │   └── useAnimation.ts  # rAFループ管理
│       │   ├── store/
│       │   │   └── flowStore.ts     # Zustand store
│       │   ├── lib/
│       │   │   ├── flowCalculator.ts  # 疑似フロー計算
│       │   │   └── currencies.ts      # 通貨マスタ・BISウェイト
│       │   ├── types/
│       │   │   └── index.ts
│       │   ├── App.tsx
│       │   └── main.tsx
│       ├── index.html
│       ├── vite.config.ts
│       └── package.json
├── workers/
│   └── rate-fetcher/               # Cloudflare Workers（Cron）
│       ├── src/
│       │   └── index.ts            # Cronハンドラ・Twelve Data取得・D1書き込み
│       ├── wrangler.toml
│       └── package.json
├── functions/                      # Cloudflare Pages Functions
│   └── api/
│       └── flows.ts                # GET /api/flows
├── migrations/                     # D1マイグレーション
│   └── 0001_create_rates.sql
├── wrangler.toml                   # Pages全体の設定（D1バインディング）
├── package.json                    # ワークスペースルート
└── .env.example
```

---

## パッケージ管理（yarn workspaces）

### ルート `package.json`

```json
{
  "private": true,
  "workspaces": [
    "apps/web",
    "workers/rate-fetcher"
  ],
  "scripts": {
    "dev": "yarn workspace web dev",
    "build": "yarn workspace web build",
    "deploy:worker": "yarn workspace rate-fetcher deploy"
  }
}
```

### よく使うコマンド

```bash
# 依存インストール
yarn install

# Web開発サーバー起動
yarn dev

# Webビルド
yarn build

# Workerデプロイ
yarn deploy:worker

# D1マイグレーション実行
npx wrangler d1 migrations apply forexflow-db --remote
```

---

## D1 データベース設計

### マイグレーション（`migrations/0001_create_rates.sql`）

```sql
CREATE TABLE IF NOT EXISTS rates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  pair       TEXT    NOT NULL,        -- 'USD/JPY' 形式
  rate       REAL    NOT NULL,
  fetched_at INTEGER NOT NULL         -- Unix timestamp（秒）
);

CREATE INDEX IF NOT EXISTS idx_rates_pair_fetched
  ON rates (pair, fetched_at DESC);
```

### データ保持ポリシー

- Cron実行のたびに古いデータを削除（直近48件/ペアのみ保持）
- 28ペア × 48件 = 1,344行が最大レコード数
- ストレージ使用量：数十KB程度（無料枠500MBに対して極小）

---

## Twelve Data API

### 取得戦略

全28ペアを個別リクエストすると1回28リクエスト → 5分間隔で1日8,064リクエスト（無料枠800/日を大幅超過）。  
`/time_series` エンドポイントの複数シンボル対応を使い、**1回のリクエストに集約**する。

```
GET https://api.twelvedata.com/time_series
  ?symbol=EUR/USD,EUR/JPY,EUR/GBP,EUR/CHF,EUR/AUD,EUR/CAD,EUR/CNY
  &interval=5min
  &outputsize=2
  &apikey={TWELVE_DATA_API_KEY}
```

- 1回1リクエスト → 5分間隔で1日288リクエスト ✅ 無料枠800/日に収まる

### クロスレート計算

EUR建てレートから全ペアのクロスレートを計算：

```typescript
// 例: USD/JPY = EUR/JPY ÷ EUR/USD
const usdJpy = rates['EUR/JPY'] / rates['EUR/USD'];
```

### Workersのシークレット管理

```bash
# APIキーをWorkersシークレットに登録（コードに書かない）
npx wrangler secret put TWELVE_DATA_API_KEY
```

---

## Workers Cron（`workers/rate-fetcher/src/index.ts`）

### `wrangler.toml`（Workers用）

```toml
name = "forexflow-rate-fetcher"
main = "src/index.ts"
compatibility_date = "2024-01-01"

[triggers]
crons = ["*/5 * * * *"]

[[d1_databases]]
binding = "DB"
database_name = "forexflow-db"
database_id = "YOUR_D1_DATABASE_ID"
```

### 処理フロー

```typescript
export default {
  async scheduled(event, env, ctx) {
    // 1. Twelve Data APIからEUR建てレート取得
    // 2. クロスレート計算（28ペア分）
    // 3. D1にINSERT
    // 4. 古いデータを削除（各ペア最新48件を超えた分）
  }
}
```

---

## Pages Functions（`functions/api/flows.ts`）

### レスポンス形式

```typescript
// GET /api/flows
[
  {
    from: "USD",
    to: "JPY",
    volume: 0.82,           // 0.0〜1.0（正規化済み）
    dominantDir: "forward", // USDからJPYへの流れが強い
    changeRate: 0.0031,     // 変化率（絶対値）
    bisWeight: 0.87,
    rate: 149.5             // 現在レート
  },
  ...
]
```

### D1クエリ

```sql
-- 各ペアの最新2件を取得して変化率を計算
SELECT pair, rate, fetched_at
FROM rates
WHERE pair = ?
ORDER BY fetched_at DESC
LIMIT 2
```

### `wrangler.toml`（Pages用）

```toml
name = "forexflow"
compatibility_date = "2024-01-01"

[[d1_databases]]
binding = "DB"
database_name = "forexflow-db"
database_id = "YOUR_D1_DATABASE_ID"
```

---

## 疑似フロー計算（`src/lib/flowCalculator.ts`）

### アルゴリズム

```
volume = clamp(|Δrate| × bisWeight × sessionFactor, 0.05, 1.0)

dominantDir:
  Δrate > 0 → 'forward'  （from通貨が強い）
  Δrate < 0 → 'backward' （to通貨が強い）
```

- `Δrate`：`(currentRate - previousRate) / previousRate`
- `sessionFactor`：UTC時刻で市場セッションに応じた係数
  - 東京セッション（00:00〜08:00 UTC）：1.3（JPY関連ペアに追加 ×1.2）
  - ロンドンセッション（08:00〜16:00 UTC）：1.5
  - NYセッション（13:00〜21:00 UTC）：1.4
  - オフピーク：1.0
- 全ペアのvolume算出後、最大値で正規化（0〜1にスケール）
- 初回ロード時（D1データが1件しかない場合）：`volume = bisWeight × 0.5` で初期化

### 関数シグネチャ

```typescript
export function calcFlowEdges(rates: RateRecord[]): FlowEdge[];
export function getSessionFactor(utcHour: number, pair: [string, string]): number;
export function normalizeVolumes(edges: FlowEdge[]): FlowEdge[];
```

---

## 通貨マスタ（`src/lib/currencies.ts`）

```typescript
export const CURRENCIES = [
  { id: 'USD', name: 'US Dollar',         color: '#00d4ff' },
  { id: 'EUR', name: 'Euro',              color: '#7c6fff' },
  { id: 'JPY', name: 'Japanese Yen',      color: '#ff6b9d' },
  { id: 'GBP', name: 'British Pound',     color: '#ffd93d' },
  { id: 'CHF', name: 'Swiss Franc',       color: '#6bcb77' },
  { id: 'AUD', name: 'Australian Dollar', color: '#ff9f43' },
  { id: 'CAD', name: 'Canadian Dollar',   color: '#ff6b6b' },
  { id: 'CNY', name: 'Chinese Yuan',      color: '#48dbfb' },
] as const;

export type CurrencyId = typeof CURRENCIES[number]['id'];

// BIS Triennial Survey 2022 取引シェアを正規化
export const BIS_WEIGHTS: Record<string, number> = {
  'EUR/USD': 1.00, 'USD/JPY': 0.87, 'GBP/USD': 0.50,
  'AUD/USD': 0.27, 'USD/CAD': 0.22, 'USD/CHF': 0.15,
  'USD/CNY': 0.10, 'EUR/JPY': 0.17, 'EUR/GBP': 0.15,
  'EUR/CHF': 0.10, 'EUR/CAD': 0.07, 'EUR/AUD': 0.07,
  'GBP/JPY': 0.12,
  // 未定義ペアは 0.05 をデフォルト値とする
};

export function getBisWeight(a: CurrencyId, b: CurrencyId): number {
  const key = [a, b].sort().join('/');
  return BIS_WEIGHTS[key] ?? 0.05;
}
```

---

## 型定義（`src/types/index.ts`）

```typescript
export interface RateRecord {
  pair: string;
  rate: number;
  fetched_at: number;
}

export interface FlowEdge {
  from: string;
  to: string;
  volume: number;            // 0.0〜1.0（正規化済み）
  dominantDir: 'forward' | 'backward';
  changeRate: number;
  bisWeight: number;
  rate: number;
}

export interface Particle {
  edge: FlowEdge;
  t: number;                 // 0〜1 パス上の位置
  speed: number;
  size: number;
  opacity: number;
  color: string;
  fx: number; fy: number;   // 始点
  cpx: number; cpy: number; // Bézier制御点
  tx: number; ty: number;   // 終点
}

export interface NodePosition {
  id: string;
  x: number;
  y: number;
  angle: number;
  color: string;
  name: string;
}
```

---

## Zustand Store（`src/store/flowStore.ts`）

```typescript
interface FlowStore {
  edges: FlowEdge[];
  particles: Particle[];
  selectedNode: string | null;
  hoveredNode: string | null;
  isLoading: boolean;
  error: string | null;
  lastUpdated: number | null;

  setEdges: (edges: FlowEdge[]) => void;
  setParticles: (particles: Particle[]) => void;
  setSelectedNode: (id: string | null) => void;
  setHoveredNode: (id: string | null) => void;
  setLoading: (v: boolean) => void;
  setError: (msg: string | null) => void;
}
```

---

## Canvas描画（`src/components/ForexCanvas.tsx`）

### レイアウト計算

```typescript
// キャンバスサイズはコンテナに追従（ResizeObserver）
const cx = width / 2;
const cy = height / 2;
const radius = Math.min(width, height) * 0.36;

const angle = (index / CURRENCIES.length) * Math.PI * 2 - Math.PI / 2;
const x = cx + Math.cos(angle) * radius;
const y = cy + Math.sin(angle) * radius;
```

### 描画レイヤー順序（毎フレーム）

1. `clearRect` でクリア
2. 背景グリッド（薄い線、`rgba(255,255,255,0.02)`）
3. 中心オーブ（ラジアルグラジェント）
4. フローライン（Quadratic Bézier曲線）
   - 太さ：`1 + edge.volume * 6`（px）
   - 色：出発ノードカラー（グラジェント、透明度付き）
   - `selectedNode` がある場合、非関連ラインは描画スキップ
5. パーティクル（流れる粒子）
   - `t` を毎フレーム `speed` 分進める
   - `t >= 1` になったら削除
   - 末尾トレイル：`t - 0.05` の位置に小さい円を追加描画
6. 通貨ノード（円 + テキスト）
   - ホバー/選択時はサイズ・グロー強調
   - パルスリング：`Math.sin(time * 0.05 + angle * 2)` で脈動

### パーティクル生成（毎フレーム）

```
発生確率 = edge.volume × 0.4
上限：400個（超えたら古いものから削除）
```

### Bézier制御点

中心から離れる方向に凸となる曲線：

```typescript
function calcControlPoint(x1, y1, x2, y2, cx, cy) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = mx - cx;
  const dy = my - cy;
  const len = Math.hypot(dx, dy);
  return {
    cpx: mx + (dx / len) * len * 0.35,
    cpy: my + (dy / len) * len * 0.35,
  };
}
```

---

## データ取得（`src/hooks/useFlowData.ts`）

- `useEffect` 内で初回フェッチ → 5分毎に `setInterval` でポーリング
- フェッチ先：`/api/flows`（Pages Functions）
- エラー時：前回データを維持しstoreにエラーメッセージを保持
- クリーンアップで `clearInterval`

---

## Cloudflare Pages デプロイ設定

### ビルドコマンド（Cloudflare Pagesダッシュボード設定）

| 項目 | 値 |
|------|-----|
| Framework preset | Vite |
| Build command | `yarn build` |
| Build output directory | `apps/web/dist` |
| Root directory | `/` |
| Node.js version | 20 |

### `apps/web/vite.config.ts`

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2020',
  },
});
```

---

## 環境変数

```env
# .env.example
# フロントエンドは環境変数不要（/api/flows に直接フェッチするだけ）

# Workers Secretとして登録（wrangler secret put で設定、コードには書かない）
TWELVE_DATA_API_KEY=your_api_key_here
```

---

## セットアップ手順

```bash
# 1. D1データベース作成
npx wrangler d1 create forexflow-db
# → 出力された database_id を両方の wrangler.toml に記載する

# 2. マイグレーション実行
npx wrangler d1 migrations apply forexflow-db --remote

# 3. APIキーをシークレット登録
npx wrangler secret put TWELVE_DATA_API_KEY

# 4. Workerデプロイ
yarn deploy:worker

# 5. Pagesデプロイ（GitHubリポジトリと連携して自動化推奨）
yarn build
npx wrangler pages deploy apps/web/dist
```

---

## 将来拡張（今フェーズでは実装しない）

- Supabase Auth によるユーザー認証・ウォッチリスト保存
- React Native Expo版（SVGアニメーション、Reanimated 3）
- 過去24hフロー変化のリプレイ機能
- 特定ペアのvolume急変時のアラート通知

---

## 実装上の注意

- Canvas描画は `useEffect` 内で `requestAnimationFrame` ループを起動し、クリーンアップで `cancelAnimationFrame` すること
- `stateRef`（useRef）でアニメーションループ内の最新stateを参照する（stale closure回避）
- ResizeObserverでcanvasサイズをコンテナに追従させ、`canvas.width / canvas.height` を物理ピクセルで設定すること（Retinaディスプレイのぼやけ防止は `devicePixelRatio` を掛ける）
- Tailwindはレイアウト・ヘッダー・サイドバーに使用。Canvas内の描画はすべてCanvas 2D APIで行う
- D1はSQLiteのため、`INTEGER` 型はBigIntではなくNumberで扱う

---

## レスポンシブ対応

スマホ・タブレット・デスクトップで最適なレイアウトに切り替える。  
ブレークポイントはTailwindのデフォルト（`sm: 640px` / `md: 768px` / `lg: 1024px`）を使用。

### レイアウト切り替え

| 画面幅 | レイアウト |
|--------|-----------|
| `< 640px`（スマホ縦） | Canvas全画面、サイドバーは下部ドロワー |
| `640px〜1023px`（タブレット） | Canvas全画面、サイドバーは下部ドロワー |
| `>= 1024px`（デスクトップ） | Canvas + 右サイドバー（240px固定）の横並び |

### スマホ・タブレット（`< 1024px`）

**Canvas**
- 画面全体（`width: 100vw`, `height: 100dvh` - ダイナミックビューポート使用）
- ノード円の半径：`Math.min(width, height) * 0.38`（デスクトップより少し大きく）
- ノードラベルサイズ：`10px`（デスクトップと同じ）
- タッチ操作：`touchstart` でホバー相当の強調、`touchend` でノード選択・解除
- ピンチズームは無効（`touch-action: none`）

**サイドバー → ボトムドロワー**
- 画面下部から引き出す形のドロワー（`position: fixed`, `bottom: 0`）
- 閉じた状態：高さ `56px`（ハンドルバーのみ表示）
- 開いた状態：高さ `50dvh`（スクロール可能）
- ドラッグ or タップで開閉
- ノード選択時は自動的に開く
- ドロワーの中身はデスクトップのサイドバーと同じ内容

**ヘッダー**
- 高さを `48px` に縮小（デスクトップは `64px`）
- ロゴのみ表示、最終更新時刻は省略

### デスクトップ（`>= 1024px`）

現行設計のまま（右サイドバー固定、フル表示）。

### Canvas サイズ計算（`ForexCanvas.tsx`）

```typescript
// ResizeObserverでコンテナサイズを監視
// スマホではサイドバーが重ならないようCanvasの高さを調整
const isDesktop = width >= 1024;

const canvasHeight = isDesktop
  ? containerHeight
  : window.innerHeight; // dvhをJSで計算

// ノード配置半径もレスポンシブに
const radius = Math.min(canvasWidth, canvasHeight) * (isDesktop ? 0.36 : 0.38);

// Retinaディスプレイ対応
const dpr = window.devicePixelRatio || 1;
canvas.width = canvasWidth * dpr;
canvas.height = canvasHeight * dpr;
canvas.style.width = `${canvasWidth}px`;
canvas.style.height = `${canvasHeight}px`;
ctx.scale(dpr, dpr);
```

### タッチイベント（`ForexCanvas.tsx`）

```typescript
// マウスイベントと並行してタッチイベントを登録
canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const touch = e.touches[0];
  const rect = canvas.getBoundingClientRect();
  handlePointerMove(touch.clientX - rect.left, touch.clientY - rect.top);
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  e.preventDefault();
  const touch = e.changedTouches[0];
  const rect = canvas.getBoundingClientRect();
  handlePointerTap(touch.clientX - rect.left, touch.clientY - rect.top);
}, { passive: false });

// ノード判定半径はタッチの場合に少し広げる（タッチは指で不正確なため）
const HIT_RADIUS_MOUSE = 36;
const HIT_RADIUS_TOUCH = 48;
```

### ボトムドロワー（`Sidebar.tsx`）

```typescript
// デスクトップ: 右サイドパネル
// モバイル: ボトムドロワー
const isDesktop = useMediaQuery('(min-width: 1024px)');

// ドロワーの開閉状態
const [drawerOpen, setDrawerOpen] = useState(false);

// ノード選択時に自動オープン
useEffect(() => {
  if (selectedNode) setDrawerOpen(true);
}, [selectedNode]);
```

ドロワーのアニメーション：
```css
/* Tailwindで実装 */
translate-y-0        /* 開いた状態 */
translate-y-[calc(100%-56px)]  /* 閉じた状態（ハンドルだけ見える） */
transition-transform duration-300 ease-in-out
```

### `index.html` のmetaタグ

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

`viewport-fit=cover` でiPhoneのノッチ・ホームバー領域まで背景を拡張する。

### セーフエリア対応（iOS）

```css
/* Tailwindのarbitrary valueで指定 */
/* ボトムドロワーの下部にホームバー分のパディングを追加 */
pb-[env(safe-area-inset-bottom)]
```

---

## インタラクティブ機能

---

### 1. 時間軸スライダー（過去フローリプレイ）

D1に保存してある過去48件分のスナップショットを時系列で再生する。

**UI配置**
- デスクトップ：Canvas下部に固定バー（高さ64px）
- モバイル：ボトムドロワーの上端に配置

**コントロール**

```
[◀◀] [▶ PLAY] [▶▶]  ━━━━●━━━━━━━━━  2026-02-23 14:35
```

- 再生ボタンで自動スクラブ（1スナップショット/秒）
- スライダーをドラッグして任意の時点に移動
- 現在時刻（ライブ）に戻るボタン「LIVE」
- リプレイ中はヘッダーに `REPLAY MODE` バッジを表示、ポーリングを停止

**データ取得**

```typescript
// GET /api/flows/history
// D1から全ペアの過去スナップショットを時系列で返す
[
  {
    fetched_at: 1708689600,  // Unix timestamp
    flows: FlowEdge[]
  },
  ...
]
```

D1クエリ：各ペアの直近48件を取得、fetched_atでグループ化してフロントに返す。

**状態管理（flowStore追加）**

```typescript
// 追加フィールド
isReplaying: boolean;
replayIndex: number;          // 0 = 最古, history.length-1 = 最新
history: HistorySnapshot[];   // GET /api/flows/history の結果
setReplayIndex: (i: number) => void;
setReplaying: (v: boolean) => void;
setHistory: (h: HistorySnapshot[]) => void;
```

---

### 2. 通貨ペアのフィルタ・強調

既存のノードクリックによる選択に加え、より細かいフィルタリングを提供する。

**フィルタパネル（サイドバー内）**

- 通貨チェックボックス：表示する通貨を個別にON/OFF
- 「主要ペアのみ」トグル：BISウェイト0.2以上のペアだけ表示
- 「アクティブのみ」トグル：volume 0.3以上のペアだけ表示
- リセットボタン：全フィルタ解除

**強調モード**

ノードを選択した状態でさらに別のノードをクリック → **ペア強調モード**に入る。

```
例：USDクリック → JPYクリック
→ USD/JPYラインのみ太く表示、他は10%の透明度に
→ ポップアップが自動表示（後述）
```

**状態管理（flowStore追加）**

```typescript
// 追加フィールド
visibleCurrencies: Set<string>;    // 表示する通貨（全選択がデフォルト）
showMajorOnly: boolean;
showActiveOnly: boolean;
secondaryNode: string | null;      // ペア強調用の2つ目のノード
setVisibleCurrencies: (s: Set<string>) => void;
setShowMajorOnly: (v: boolean) => void;
setShowActiveOnly: (v: boolean) => void;
setSecondaryNode: (id: string | null) => void;
```

---

### 3. レート詳細ポップアップ

特定ペアのライン or ペア強調モード時に表示されるオーバーレイ。

**表示トリガー**
- Canvasのフローライン上をホバー（デスクトップ）
- ペア強調モードに入ったとき（自動表示）
- サイドバーのペアリストをタップ

**ポップアップの内容**

```
┌─────────────────────────────────┐
│  USD / JPY                  ✕  │
│  149.52  ▲ +0.31%  (5m)        │
│                                 │
│  ▁▂▃▄▅▆▇█▇▆  ← ミニチャート   │
│  08:00          14:35          │
│                                 │
│  Volume:  ████████░░  82%      │
│  BIS rank: #2  (13% of FX)    │
│  Session:  🟡 London           │
└─────────────────────────────────┘
```

**配置**
- デスクトップ：カーソル付近にフォロー（画面端で自動反転）
- モバイル：画面上部に固定表示

**ミニチャートの実装**

D1の過去48件データをそのまま使用。ライブラリは使わず Canvas 2D で描画（外部依存を増やさない）。

```typescript
// ポップアップ内の小さなcanvasに折れ線グラフを描画
function drawMiniChart(
  canvas: HTMLCanvasElement,
  rates: number[],       // 時系列レート配列
  color: string          // 通貨カラー
): void
```

---

### 4. ヒートマップ表示モード

円形フロービューとは別の表示モードとして切り替え可能にする。

**切り替えUI**

ヘッダー右側にモード切替ボタン：

```
[🌊 FLOW]  [🔥 HEAT]
```

**ヒートマップのレイアウト**

8×8のグリッドで全通貨ペアのvolumeを色の濃淡で表示。

```
        USD   EUR   JPY   GBP   CHF   AUD   CAD   CNY
  USD    ─    ████  ███   ██    ██    █     █     █
  EUR   ████   ─   ███   ████  ██    █     █     █
  JPY   ███   ███   ─    ██    █     █     █     █
  GBP   ██   ████  ██    ─     █     █     █     █
  ...
```

- セルの色：通貨ペアの出発通貨カラー × volume（薄〜濃）
- セルをホバー/タップ → レート詳細ポップアップ表示（フローモードと共通）
- モード切替時はフェードイントランジション（300ms）

**実装**

ヒートマップはSVGまたはHTML table + Tailwind で実装（Canvas不要）。

```typescript
// ヒートマップ用コンポーネント
// src/components/HeatMap.tsx
interface HeatMapProps {
  edges: FlowEdge[];
  onCellHover: (edge: FlowEdge | null) => void;
  onCellClick: (edge: FlowEdge) => void;
}
```

**状態管理（flowStore追加）**

```typescript
// 追加フィールド
viewMode: 'flow' | 'heat';
setViewMode: (mode: 'flow' | 'heat') => void;
hoveredEdge: FlowEdge | null;      // ポップアップ表示用
setHoveredEdge: (e: FlowEdge | null) => void;
```

---

### インタラクション全体の状態フロー

```
[ノードクリック]
  → selectedNode をセット
  → サイドバー/ドロワーにそのノードの全ペアを表示

[ノードを2つ選択]
  → secondaryNode をセット → ペア強調モード
  → レート詳細ポップアップを自動表示

[ラインホバー（デスクトップ）]
  → hoveredEdge をセット
  → カーソル追従ポップアップ表示

[スライダー操作]
  → isReplaying = true, replayIndex を更新
  → edgesをhistory[replayIndex].flowsで上書き（ライブデータではなく履歴を表示）

[ヒートマップに切替]
  → viewMode = 'heat'
  → ForexCanvasを非表示、HeatMapコンポーネントをフェードイン
  → スライダー・フィルタは引き続き有効
```

---

### Pages Functions 追加エンドポイント

| Method | Path | 説明 |
|--------|------|------|
| GET | `/api/flows/history` | 全ペアの時系列スナップショット（過去48件） |
| GET | `/api/flows/:pair` | 特定ペアの詳細（ポップアップ用、レート配列含む） |

```typescript
// GET /api/flows/history レスポンス
interface HistorySnapshot {
  fetched_at: number;   // Unix timestamp
  flows: FlowEdge[];
}

// GET /api/flows/USDJPY レスポンス
interface PairDetail extends FlowEdge {
  rateHistory: { rate: number; fetched_at: number }[];  // ミニチャート用
}
```
