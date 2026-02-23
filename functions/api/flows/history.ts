import type { HistorySnapshot, FlowEdge } from '../../../apps/web/src/types';
import { calcFlowEdges, normalizeVolumes } from '../../../apps/web/src/lib/flowCalculator';

interface Env {
  DB: D1Database;
}

interface RateRow {
  pair: string;
  rate: number;
  fetched_at: number;
}

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const db = ctx.env.DB;

  try {
    // 全ペアの過去48件を取得
    const result = await db.prepare(`
      SELECT pair, rate, fetched_at
      FROM rates
      ORDER BY fetched_at DESC
      LIMIT 1344
    `).all<RateRow>();

    const rates = result.results ?? [];

    // fetched_atでグループ化（5分刻みなので近い時刻をまとめる）
    const snapshots = new Map<number, typeof rates>();

    for (const row of rates) {
      // 5分単位に丸める
      const rounded = Math.floor(row.fetched_at / 300) * 300;
      if (!snapshots.has(rounded)) snapshots.set(rounded, []);
      snapshots.get(rounded)!.push(row);
    }

    // 時系列順にソート（古い→新しい）
    const sorted = Array.from(snapshots.entries())
      .sort((a, b) => a[0] - b[0]);

    const history: HistorySnapshot[] = sorted.map(([fetched_at, snapshotRates]) => {
      // 各スナップショット内でフロー計算（前のスナップショットとの差分が必要だが、
      // ここでは簡略化してそのスナップショット内の2時点データを使用）
      const flows: FlowEdge[] = calcFlowEdges(snapshotRates);
      return { fetched_at, flows };
    });

    return new Response(JSON.stringify(history), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('history.ts error:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
