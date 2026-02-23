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

export interface HistorySnapshot {
  fetched_at: number;
  flows: FlowEdge[];
}

export interface PairDetail extends FlowEdge {
  rateHistory: { rate: number; fetched_at: number }[];
}
