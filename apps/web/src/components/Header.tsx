import { useFlowStore } from '../store/flowStore';

export default function Header() {
  const { lastUpdated, isReplaying, viewMode, setViewMode } = useFlowStore();

  const formattedTime = lastUpdated
    ? new Date(lastUpdated).toLocaleTimeString()
    : '---';

  return (
    <header className="flex items-center justify-between px-4 bg-black/60 backdrop-blur-sm border-b border-white/10 shrink-0 h-12 lg:h-16">
      <div className="flex items-center gap-3">
        <img src="/icon-192.png" alt="ForexFlow" className="w-6 h-6 lg:w-8 lg:h-8 rounded" />
        <span className="text-white font-bold text-sm lg:text-base tracking-widest">FOREXFLOW</span>
        {isReplaying && (
          <span className="text-xs bg-amber-500/20 text-amber-400 border border-amber-500/40 px-2 py-0.5 rounded">
            REPLAY MODE
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 lg:gap-4">
        {/* ビューモード切り替え */}
        <div className="flex rounded overflow-hidden border border-white/10">
          <button
            onClick={() => setViewMode('flow')}
            className={`px-2 lg:px-3 py-1 text-xs font-mono transition-colors ${
              viewMode === 'flow' ? 'bg-blue-500/30 text-blue-300' : 'text-white/40 hover:text-white/70'
            }`}
          >
            FLOW
          </button>
          <button
            onClick={() => setViewMode('heat')}
            className={`px-2 lg:px-3 py-1 text-xs font-mono transition-colors ${
              viewMode === 'heat' ? 'bg-orange-500/30 text-orange-300' : 'text-white/40 hover:text-white/70'
            }`}
          >
            HEAT
          </button>
        </div>

        {/* 最終更新（デスクトップのみ） */}
        <span className="hidden lg:block text-white/40 text-xs font-mono">
          UPDATED {formattedTime}
        </span>
      </div>
    </header>
  );
}
