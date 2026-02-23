import { create } from 'zustand';
import type { FlowEdge, Particle, HistorySnapshot } from '../types';

interface FlowStore {
  edges: FlowEdge[];
  particles: Particle[];
  selectedNode: string | null;
  hoveredNode: string | null;
  secondaryNode: string | null;
  hoveredEdge: FlowEdge | null;
  isLoading: boolean;
  error: string | null;
  lastUpdated: number | null;

  // リプレイ
  isReplaying: boolean;
  replayIndex: number;
  history: HistorySnapshot[];

  // フィルタ
  visibleCurrencies: Set<string>;
  showMajorOnly: boolean;
  showActiveOnly: boolean;

  // ビューモード
  viewMode: 'flow' | 'heat';

  // アクション
  setEdges: (edges: FlowEdge[]) => void;
  setParticles: (particles: Particle[]) => void;
  setSelectedNode: (id: string | null) => void;
  setHoveredNode: (id: string | null) => void;
  setSecondaryNode: (id: string | null) => void;
  setHoveredEdge: (e: FlowEdge | null) => void;
  setLoading: (v: boolean) => void;
  setError: (msg: string | null) => void;
  setLastUpdated: (t: number) => void;

  setReplaying: (v: boolean) => void;
  setReplayIndex: (i: number) => void;
  setHistory: (h: HistorySnapshot[]) => void;

  setVisibleCurrencies: (s: Set<string>) => void;
  setShowMajorOnly: (v: boolean) => void;
  setShowActiveOnly: (v: boolean) => void;

  setViewMode: (mode: 'flow' | 'heat') => void;
}

const ALL_CURRENCIES = new Set(['USD', 'EUR', 'JPY', 'GBP', 'CHF', 'AUD', 'CAD', 'CNY']);

export const useFlowStore = create<FlowStore>((set) => ({
  edges: [],
  particles: [],
  selectedNode: null,
  hoveredNode: null,
  secondaryNode: null,
  hoveredEdge: null,
  isLoading: false,
  error: null,
  lastUpdated: null,

  isReplaying: false,
  replayIndex: 0,
  history: [],

  visibleCurrencies: ALL_CURRENCIES,
  showMajorOnly: false,
  showActiveOnly: false,

  viewMode: 'flow',

  setEdges: (edges) => set({ edges }),
  setParticles: (particles) => set({ particles }),
  setSelectedNode: (id) => set({ selectedNode: id }),
  setHoveredNode: (id) => set({ hoveredNode: id }),
  setSecondaryNode: (id) => set({ secondaryNode: id }),
  setHoveredEdge: (e) => set({ hoveredEdge: e }),
  setLoading: (v) => set({ isLoading: v }),
  setError: (msg) => set({ error: msg }),
  setLastUpdated: (t) => set({ lastUpdated: t }),

  setReplaying: (v) => set({ isReplaying: v }),
  setReplayIndex: (i) => set({ replayIndex: i }),
  setHistory: (h) => set({ history: h }),

  setVisibleCurrencies: (s) => set({ visibleCurrencies: s }),
  setShowMajorOnly: (v) => set({ showMajorOnly: v }),
  setShowActiveOnly: (v) => set({ showActiveOnly: v }),

  setViewMode: (mode) => set({ viewMode: mode }),
}));
