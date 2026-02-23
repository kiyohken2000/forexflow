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
// キーは [a, b].sort().join('/') 形式（アルファベット順）
export const BIS_WEIGHTS: Record<string, number> = {
  'EUR/USD': 1.00, 'JPY/USD': 0.87, 'GBP/USD': 0.50,
  'AUD/USD': 0.27, 'CAD/USD': 0.22, 'CHF/USD': 0.15,
  'CNY/USD': 0.10, 'EUR/JPY': 0.17, 'EUR/GBP': 0.15,
  'CHF/EUR': 0.10, 'CAD/EUR': 0.07, 'AUD/EUR': 0.07,
  'GBP/JPY': 0.12,
  // 未定義ペアは 0.05 をデフォルト値とする
};

export function getBisWeight(a: CurrencyId, b: CurrencyId): number {
  const key = [a, b].sort().join('/');
  return BIS_WEIGHTS[key] ?? 0.05;
}

export function getCurrencyColor(id: string): string {
  const currency = CURRENCIES.find(c => c.id === id);
  return currency?.color ?? '#ffffff';
}
