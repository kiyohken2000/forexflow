import type { FlowEdge, RateRecord } from '../types';
import { CURRENCIES, getBisWeight, type CurrencyId } from './currencies';

export function getSessionFactor(utcHour: number, pair: [string, string]): number {
  const hasJpy = pair.includes('JPY');
  let factor = 1.0;

  // セッション重複を考慮して最大値を取る
  if (utcHour >= 0 && utcHour < 8) {
    // 東京セッション
    factor = 1.3;
    if (hasJpy) factor *= 1.2;
  } else if (utcHour >= 8 && utcHour < 13) {
    // ロンドンセッション（ニューヨーク前）
    factor = 1.5;
  } else if (utcHour >= 13 && utcHour < 16) {
    // ロンドン + NYセッション重複
    factor = Math.max(1.5, 1.4);
  } else if (utcHour >= 16 && utcHour < 21) {
    // NYセッション
    factor = 1.4;
  } else {
    factor = 1.0;
  }

  return factor;
}

export function calcFlowEdges(rates: RateRecord[]): FlowEdge[] {
  const utcHour = new Date().getUTCHours();
  const edges: FlowEdge[] = [];

  const currencies = CURRENCIES.map(c => c.id as CurrencyId);

  for (let i = 0; i < currencies.length; i++) {
    for (let j = i + 1; j < currencies.length; j++) {
      const a = currencies[i];
      const b = currencies[j];
      const bisWeight = getBisWeight(a, b);

      // このペアの直近2件のレートを探す
      const pairKey = `${a}/${b}`;
      const reversePairKey = `${b}/${a}`;

      const pairRates = rates
        .filter(r => r.pair === pairKey || r.pair === reversePairKey)
        .sort((x, y) => y.fetched_at - x.fetched_at);

      let changeRate = 0;
      let currentRate = bisWeight; // fallback
      let dominantDir: 'forward' | 'backward' = 'forward';

      if (pairRates.length >= 2) {
        let latest = pairRates[0].rate;
        let prev = pairRates[1].rate;

        // ペア方向を統一（a/bの向きに正規化）
        if (pairRates[0].pair === reversePairKey) {
          latest = 1 / latest;
          prev = 1 / prev;
        }

        currentRate = latest;
        changeRate = (latest - prev) / prev;
        dominantDir = changeRate >= 0 ? 'forward' : 'backward';
      } else if (pairRates.length === 1) {
        currentRate = pairRates[0].pair === reversePairKey
          ? 1 / pairRates[0].rate
          : pairRates[0].rate;
      }

      const sessionFactor = getSessionFactor(utcHour, [a, b]);
      const rawVolume = pairRates.length >= 2
        ? Math.abs(changeRate) * bisWeight * sessionFactor
        : bisWeight * 0.5;

      edges.push({
        from: a,
        to: b,
        volume: rawVolume,
        dominantDir,
        changeRate: Math.abs(changeRate),
        bisWeight,
        rate: currentRate,
      });
    }
  }

  return normalizeVolumes(edges);
}

export function normalizeVolumes(edges: FlowEdge[]): FlowEdge[] {
  if (edges.length === 0) return edges;

  const maxVolume = Math.max(...edges.map(e => e.volume));
  if (maxVolume === 0) return edges;

  return edges.map(e => ({
    ...e,
    volume: Math.max(0.05, Math.min(1.0, e.volume / maxVolume)),
  }));
}
