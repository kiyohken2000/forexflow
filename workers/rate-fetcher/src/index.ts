// EUR建て通貨ペアシンボル一覧（Twelve Data APIに送るシンボル）
const EUR_SYMBOLS = [
  'EUR/USD', 'EUR/JPY', 'EUR/GBP', 'EUR/CHF',
  'EUR/AUD', 'EUR/CAD', 'EUR/CNY',
] as const;

type EurSymbol = typeof EUR_SYMBOLS[number];

// 全8通貨から28ペアを生成
const CURRENCIES = ['USD', 'EUR', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'CNY'] as const;
type Currency = typeof CURRENCIES[number];

interface Env {
  DB: D1Database;
  TWELVE_DATA_API_KEY: string;
}

interface TwelveDataSeries {
  values: { datetime: string; open: string; close: string }[];
  status: string;
}

interface TwelveDataResponse {
  [symbol: string]: TwelveDataSeries;
}

/** EUR建てレートからクロスレートを計算 */
function calcCrossRates(eurRates: Record<string, number>): Record<string, number> {
  const rates: Record<string, number> = { ...eurRates };

  // EUR自身は1.0
  rates['EUR'] = 1.0;

  const crosses: Record<string, number> = {};

  const curs = Object.keys(rates) as Currency[];
  for (let i = 0; i < curs.length; i++) {
    for (let j = i + 1; j < curs.length; j++) {
      const a = curs[i];
      const b = curs[j];
      if (!rates[a] || !rates[b]) continue;

      // EUR/A と EUR/B からA/Bを計算
      // EUR/A = rateA, EUR/B = rateB
      // A/B = rateB / rateA
      const pair = `${a}/${b}`;
      crosses[pair] = rates[b] / rates[a];
    }
  }

  return crosses;
}

export default {
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    const apiKey = env.TWELVE_DATA_API_KEY;
    if (!apiKey) {
      console.error('TWELVE_DATA_API_KEY is not set');
      return;
    }

    const symbols = EUR_SYMBOLS.join(',');
    const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbols)}&interval=5min&outputsize=2&apikey=${apiKey}`;

    let data: TwelveDataResponse;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json() as TwelveDataResponse;
    } catch (err) {
      console.error('Failed to fetch from Twelve Data:', err);
      return;
    }

    // EUR建てレートを抽出（最新のcloseレートを使用）
    const eurRates: Record<string, number> = {};

    for (const symbol of EUR_SYMBOLS) {
      const series = data[symbol];
      if (!series || series.status === 'error' || !series.values?.length) {
        console.warn(`No data for ${symbol}`);
        continue;
      }
      // valueは新しい順なので[0]が最新
      const latestClose = parseFloat(series.values[0].close);
      if (!isNaN(latestClose)) {
        // EUR/XXX → XXX のレート（EUR基準）
        const quoteCurrency = symbol.split('/')[1];
        eurRates[quoteCurrency] = latestClose;
      }
    }

    if (Object.keys(eurRates).length === 0) {
      console.error('No valid rates extracted');
      return;
    }

    // クロスレート計算（28ペア）
    const crossRates = calcCrossRates(eurRates);
    const now = Math.floor(Date.now() / 1000);

    // D1にINSERT（バルク）
    const insertStatements: D1PreparedStatement[] = [];
    for (const [pair, rate] of Object.entries(crossRates)) {
      insertStatements.push(
        env.DB.prepare('INSERT INTO rates (pair, rate, fetched_at) VALUES (?, ?, ?)')
          .bind(pair, rate, now)
      );
    }

    try {
      await env.DB.batch(insertStatements);
      console.log(`Inserted ${insertStatements.length} rate records`);
    } catch (err) {
      console.error('D1 INSERT error:', err);
      return;
    }

    // 古いデータを削除（各ペア最新48件を超えた分）
    const deleteStatements: D1PreparedStatement[] = [];
    for (const pair of Object.keys(crossRates)) {
      deleteStatements.push(
        env.DB.prepare(`
          DELETE FROM rates
          WHERE pair = ?
          AND id NOT IN (
            SELECT id FROM rates
            WHERE pair = ?
            ORDER BY fetched_at DESC
            LIMIT 48
          )
        `).bind(pair, pair)
      );
    }

    try {
      await env.DB.batch(deleteStatements);
      console.log('Old records cleaned up');
    } catch (err) {
      console.error('D1 DELETE error:', err);
    }
  },
};
