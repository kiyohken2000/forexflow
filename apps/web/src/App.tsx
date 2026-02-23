import { useState } from 'react';
import { useFlowStore } from './store/flowStore';
import { useFlowData } from './hooks/useFlowData';
import ForexCanvas from './components/ForexCanvas';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import HeatMap from './components/HeatMap';
import RatePopup from './components/RatePopup';
import TimeSlider from './components/TimeSlider';
import type { FlowEdge } from './types';

export default function App() {
  useFlowData();

  const {
    edges, isLoading, error, viewMode,
    setHoveredEdge,
    selectedNode, secondaryNode, setSelectedNode, setSecondaryNode,
  } = useFlowStore();

  const [popupEdge, setPopupEdge] = useState<string | null>(null);
  const [popupPos, setPopupPos] = useState<{ x: number; y: number } | undefined>();

  // ペア強調モード時にポップアップ自動表示
  const effectivePairKey = selectedNode && secondaryNode
    ? `${selectedNode}/${secondaryNode}`
    : null;

  const handleHeatCellClick = (edge: FlowEdge) => {
    setPopupEdge(`${edge.from}/${edge.to}`);
    setPopupPos(undefined);
  };

  const handleHeatCellHover = (edge: FlowEdge | null) => {
    setHoveredEdge(edge);
  };

  const closePopup = () => {
    setPopupEdge(null);
    setSelectedNode(null);
    setSecondaryNode(null);
  };

  const activePopupKey = effectivePairKey ?? popupEdge;

  return (
    <div className="flex flex-col h-dvh bg-gray-950 text-white overflow-hidden">
      {/* ヘッダー */}
      <Header />

      {/* メインエリア */}
      <div className="flex flex-1 overflow-hidden">
        {/* Canvas / HeatMap */}
        <main className="flex-1 relative overflow-hidden">
          {isLoading && edges.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center z-10">
              <div className="text-white/40 text-sm font-mono animate-pulse">LOADING FLOWS...</div>
            </div>
          )}

          {error && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10 bg-red-500/20 border border-red-500/40 text-red-400 text-xs px-3 py-1.5 rounded">
              {error}
            </div>
          )}

          <div
            className={`absolute inset-0 transition-opacity duration-300 ${
              viewMode === 'flow' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <ForexCanvas />
          </div>

          <div
            className={`absolute inset-0 transition-opacity duration-300 ${
              viewMode === 'heat' ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <HeatMap
              edges={edges}
              onCellHover={handleHeatCellHover}
              onCellClick={handleHeatCellClick}
            />
          </div>

          {/* レート詳細ポップアップ */}
          {activePopupKey && (
            <RatePopup
              pairKey={activePopupKey}
              position={popupPos}
              onClose={closePopup}
            />
          )}
        </main>

        {/* デスクトップサイドバー */}
        <Sidebar />
      </div>

      {/* タイムスライダー */}
      <TimeSlider />
    </div>
  );
}
