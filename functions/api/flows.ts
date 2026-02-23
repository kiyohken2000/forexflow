import type { FlowEdge } from '../../apps/web/src/types';
import { calcFlowEdges } from '../../apps/web/src/lib/flowCalculator';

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
    // 各ペアの最新2件を取得
    const result = await db.prepare(`
      SELECT pair, rate, fetched_at
      FROM rates r1
      WHERE fetched_at >= (
        SELECT fetched_at FROM rates r2
        WHERE r2.pair = r1.pair
        ORDER BY fetched_at DESC
        LIMIT 1 OFFSET 1
      )
      ORDER BY pair, fetched_at DESC
    `).all<RateRow>();

    const rates = result.results ?? [];

    // フロー計算
    const edges: FlowEdge[] = calcFlowEdges(rates);

    return new Response(JSON.stringify(edges), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('flows.ts error:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
