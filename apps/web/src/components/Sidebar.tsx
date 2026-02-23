import { useEffect, useState } from 'react';
import { useFlowStore } from '../store/flowStore';
import { CURRENCIES, getCurrencyColor } from '../lib/currencies';
import type { FlowEdge } from '../types';

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = (e: MediaQueryListEvent) => setMatches(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [query]);
  return matches;
}

function FlowList({ edges, currencyId }: { edges: FlowEdge[]; currencyId: string }) {
  const relatedEdges = edges
    .filter(e => e.from === currencyId || e.to === currencyId)
    .sort((a, b) => b.volume - a.volume);

  if (relatedEdges.length === 0) {
    return <p className="text-white/30 text-xs">No flow data</p>;
  }

  return (
    <div className="space-y-2">
      {relatedEdges.map(edge => {
        const partner = edge.from === currencyId ? edge.to : edge.from;
        const partnerColor = getCurrencyColor(partner);
        const isGain = (edge.from === currencyId && edge.dominantDir === 'forward') ||
                       (edge.to === currencyId && edge.dominantDir === 'backward');
        return (
          <div key={`${edge.from}-${edge.to}`} className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full shrink-0" style={{ background: partnerColor }} />
            <span className="text-white/70 text-xs font-mono w-8">{partner}</span>
            <div className="flex-1 h-1.5 bg-white/10 rounded">
              <div
                className="h-full rounded transition-all duration-500"
                style={{
                  width: `${edge.volume * 100}%`,
                  background: isGain ? '#22c55e' : '#ef4444',
                }}
              />
            </div>
            <span className={`text-xs font-mono w-12 text-right ${isGain ? 'text-green-400' : 'text-red-400'}`}>
              {isGain ? '+' : '-'}{(edge.changeRate * 100).toFixed(3)}%
            </span>
          </div>
        );
      })}
    </div>
  );
}

function FilterPanel() {
  const {
    visibleCurrencies, setVisibleCurrencies,
    showMajorOnly, setShowMajorOnly,
    showActiveOnly, setShowActiveOnly,
  } = useFlowStore();

  const toggleCurrency = (id: string) => {
    const next = new Set(visibleCurrencies);
    if (next.has(id)) {
      if (next.size > 1) next.delete(id);
    } else {
      next.add(id);
    }
    setVisibleCurrencies(next);
  };

  const resetFilters = () => {
    setVisibleCurrencies(new Set(CURRENCIES.map(c => c.id)));
    setShowMajorOnly(false);
    setShowActiveOnly(false);
  };

  return (
    <div className="space-y-3">
      <div>
        <p className="text-white/40 text-xs mb-2 font-mono">CURRENCIES</p>
        <div className="flex flex-wrap gap-1.5">
          {CURRENCIES.map(c => (
            <button
              key={c.id}
              onClick={() => toggleCurrency(c.id)}
              className={`px-2 py-0.5 rounded text-xs font-mono border transition-colors ${
                visibleCurrencies.has(c.id)
                  ? 'border-current opacity-100'
                  : 'border-white/10 opacity-30'
              }`}
              style={{ color: c.color, borderColor: visibleCurrencies.has(c.id) ? c.color : undefined }}
            >
              {c.id}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showMajorOnly}
            onChange={e => setShowMajorOnly(e.target.checked)}
            className="accent-blue-500"
          />
          <span className="text-white/60 text-xs">Major pairs only (BIS &gt;0.2)</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showActiveOnly}
            onChange={e => setShowActiveOnly(e.target.checked)}
            className="accent-blue-500"
          />
          <span className="text-white/60 text-xs">Active pairs only (vol &gt;0.3)</span>
        </label>
      </div>

      <button
        onClick={resetFilters}
        className="text-xs text-white/30 hover:text-white/60 transition-colors"
      >
        Reset filters
      </button>
    </div>
  );
}

function SidebarContent() {
  const { selectedNode, secondaryNode, edges } = useFlowStore();

  const currencyInfo = CURRENCIES.find(c => c.id === selectedNode);
  const secondaryCurrencyInfo = CURRENCIES.find(c => c.id === secondaryNode);

  const selectedEdge = selectedNode && secondaryNode
    ? edges.find(e =>
        (e.from === selectedNode && e.to === secondaryNode) ||
        (e.from === secondaryNode && e.to === selectedNode)
      )
    : null;

  return (
    <div className="p-4 space-y-6 overflow-y-auto h-full">
      {selectedEdge ? (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full" style={{ background: getCurrencyColor(selectedEdge.from) }} />
            <span className="text-white font-bold font-mono">{selectedEdge.from}/{selectedEdge.to}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-white/5 rounded p-2">
              <p className="text-white/40 mb-1">Rate</p>
              <p className="text-white font-mono">{selectedEdge.rate.toFixed(4)}</p>
            </div>
            <div className="bg-white/5 rounded p-2">
              <p className="text-white/40 mb-1">Change</p>
              <p className={`font-mono ${selectedEdge.dominantDir === 'forward' ? 'text-green-400' : 'text-red-400'}`}>
                {selectedEdge.dominantDir === 'forward' ? '+' : '-'}
                {(selectedEdge.changeRate * 100).toFixed(3)}%
              </p>
            </div>
            <div className="bg-white/5 rounded p-2">
              <p className="text-white/40 mb-1">Volume</p>
              <div className="flex items-center gap-1">
                <div className="flex-1 h-1 bg-white/10 rounded">
                  <div className="h-full bg-blue-400 rounded" style={{ width: `${selectedEdge.volume * 100}%` }} />
                </div>
                <span className="text-white/60">{Math.round(selectedEdge.volume * 100)}%</span>
              </div>
            </div>
            <div className="bg-white/5 rounded p-2">
              <p className="text-white/40 mb-1">BIS weight</p>
              <p className="text-white font-mono">{selectedEdge.bisWeight.toFixed(2)}</p>
            </div>
          </div>
        </div>
      ) : currencyInfo ? (
        <div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-3 h-3 rounded-full" style={{ background: currencyInfo.color }} />
            <span className="text-white font-bold text-sm">{currencyInfo.id}</span>
          </div>
          <p className="text-white/40 text-xs mb-4">{currencyInfo.name}</p>
          {secondaryCurrencyInfo && (
            <p className="text-white/40 text-xs mb-3">
              Click another node for pair view
            </p>
          )}
          <p className="text-white/40 text-xs mb-2 font-mono">FLOWS</p>
          <FlowList edges={edges} currencyId={currencyInfo.id} />
        </div>
      ) : (
        <div>
          <p className="text-white/40 text-xs mb-1 font-mono">SELECT A NODE</p>
          <p className="text-white/20 text-xs">Click a currency node to see its flow details</p>
        </div>
      )}

      <div>
        <p className="text-white/40 text-xs mb-2 font-mono">FILTERS</p>
        <FilterPanel />
      </div>
    </div>
  );
}

export default function Sidebar() {
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { selectedNode } = useFlowStore();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (selectedNode) setDrawerOpen(true);
  }, [selectedNode]);

  if (isDesktop) {
    return (
      <aside className="w-60 shrink-0 bg-black/60 backdrop-blur-sm border-l border-white/10 overflow-hidden">
        <SidebarContent />
      </aside>
    );
  }

  // ボトムドロワー
  return (
    <div
      className={`fixed bottom-0 left-0 right-0 bg-black/90 backdrop-blur-md border-t border-white/10 z-20 transition-transform duration-300 ease-in-out`}
      style={{
        height: '50dvh',
        transform: drawerOpen ? 'translateY(0)' : 'translateY(calc(100% - 56px))',
      }}
    >
      {/* ハンドルバー */}
      <div
        className="flex items-center justify-center h-14 cursor-pointer"
        onClick={() => setDrawerOpen(v => !v)}
      >
        <div className="w-10 h-1 bg-white/20 rounded-full" />
        <span className="ml-3 text-white/40 text-xs font-mono">
          {selectedNode ? selectedNode : 'FLOWS'}
        </span>
      </div>
      <div className="h-[calc(100%-56px)]">
        <SidebarContent />
      </div>
    </div>
  );
}
