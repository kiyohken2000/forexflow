import type { PairDetail } from '../../../apps/web/src/types';
import { getBisWeight } from '../../../apps/web/src/lib/currencies';
import type { CurrencyId } from '../../../apps/web/src/lib/currencies';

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
  const pairParam = (ctx.params['pair'] as string).toUpperCase();

  // USDJPY → USD/JPY 形式に変換
  let fromCurrency: string;
  let toCurrency: string;

  if (pairParam.includes('/')) {
    [fromCurrency, toCurrency] = pairParam.split('/');
  } else if (pairParam.length === 6) {
    fromCurrency = pairParam.slice(0, 3);
    toCurrency = pairParam.slice(3, 6);
  } else {
    return new Response(JSON.stringify({ error: 'Invalid pair format' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const pairKey = `${fromCurrency}/${toCurrency}`;
  const reversePairKey = `${toCurrency}/${fromCurrency}`;

  try {
    // 直近48件を取得
    const result = await db.prepare(`
      SELECT pair, rate, fetched_at FROM rates
      WHERE pair = ? OR pair = ?
      ORDER BY fetched_at DESC
      LIMIT 96
    `).bind(pairKey, reversePairKey).all<RateRow>();

    const rows = result.results ?? [];

    if (rows.length === 0) {
      return new Response(JSON.stringify({ error: 'Pair not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // レート履歴（pairKeyの向きに正規化）
    const rateHistory = rows
      .map(r => ({
        rate: r.pair === reversePairKey ? 1 / r.rate : r.rate,
        fetched_at: r.fetched_at,
      }))
      .reverse(); // 古い順

    // 最新2件から変化率計算
    const latestRate = rateHistory[rateHistory.length - 1]?.rate ?? 0;
    const prevRate = rateHistory[rateHistory.length - 2]?.rate ?? latestRate;
    const changeRate = prevRate > 0 ? (latestRate - prevRate) / prevRate : 0;

    const bisWeight = getBisWeight(
      fromCurrency as CurrencyId,
      toCurrency as CurrencyId,
    );

    const detail: PairDetail = {
      from: fromCurrency,
      to: toCurrency,
      rate: latestRate,
      changeRate: Math.abs(changeRate),
      dominantDir: changeRate >= 0 ? 'forward' : 'backward',
      bisWeight,
      volume: 0, // フロント側でフローデータから参照
      rateHistory: rateHistory.map(r => ({ rate: r.rate, fetched_at: r.fetched_at })),
    };

    return new Response(JSON.stringify(detail), {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('[pair].ts error:', err);
    return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
