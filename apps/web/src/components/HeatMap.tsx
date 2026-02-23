import type { FlowEdge } from '../types';
import { CURRENCIES, getCurrencyColor } from '../lib/currencies';

interface HeatMapProps {
  edges: FlowEdge[];
  onCellHover: (edge: FlowEdge | null) => void;
  onCellClick: (edge: FlowEdge) => void;
}

export default function HeatMap({ edges, onCellHover, onCellClick }: HeatMapProps) {
  const getEdge = (from: string, to: string) => {
    return edges.find(e =>
      (e.from === from && e.to === to) ||
      (e.from === to && e.to === from)
    );
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-4 overflow-auto">
      <div className="min-w-max">
        {/* ヘッダー行 */}
        <div className="flex">
          <div className="w-12 h-10" />
          {CURRENCIES.map(c => (
            <div
              key={c.id}
              className="w-12 h-10 flex items-center justify-center"
            >
              <span className="text-xs font-mono font-bold" style={{ color: c.color }}>
                {c.id}
              </span>
            </div>
          ))}
        </div>

        {/* データ行 */}
        {CURRENCIES.map(row => (
          <div key={row.id} className="flex">
            {/* 行ラベル */}
            <div className="w-12 h-10 flex items-center justify-center">
              <span className="text-xs font-mono font-bold" style={{ color: row.color }}>
                {row.id}
              </span>
            </div>

            {/* セル */}
            {CURRENCIES.map(col => {
              if (row.id === col.id) {
                return (
                  <div key={col.id} className="w-12 h-10 flex items-center justify-center">
                    <div className="w-8 h-8 rounded flex items-center justify-center bg-white/5">
                      <span className="text-white/20 text-xs">—</span>
                    </div>
                  </div>
                );
              }

              const edge = getEdge(row.id, col.id);
              if (!edge) {
                return (
                  <div key={col.id} className="w-12 h-10 flex items-center justify-center">
                    <div className="w-8 h-8 rounded bg-white/5" />
                  </div>
                );
              }

              const fromColor = getCurrencyColor(edge.from);
              const alpha = Math.round(edge.volume * 0.8 * 255).toString(16).padStart(2, '0');
              const isGain = (edge.from === row.id && edge.dominantDir === 'forward') ||
                             (edge.to === row.id && edge.dominantDir === 'backward');

              return (
                <div
                  key={col.id}
                  className="w-12 h-10 flex items-center justify-center cursor-pointer"
                  onMouseEnter={() => onCellHover(edge)}
                  onMouseLeave={() => onCellHover(null)}
                  onClick={() => onCellClick(edge)}
                >
                  <div
                    className="w-8 h-8 rounded flex items-center justify-center transition-transform hover:scale-110"
                    style={{ background: `${fromColor}${alpha}` }}
                    title={`${edge.from}/${edge.to}: ${(edge.changeRate * 100).toFixed(3)}%`}
                  >
                    <span className={`text-[9px] font-mono font-bold ${isGain ? 'text-green-300' : 'text-red-300'}`}>
                      {isGain ? '▲' : '▼'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
