import { useEffect, useRef } from 'react';
import { useFlowStore } from '../store/flowStore';

export default function TimeSlider() {
  const {
    history, replayIndex, isReplaying,
    setReplayIndex, setReplaying, setEdges,
  } = useFlowStore();
  const playTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const snapshot = history[replayIndex];
  const formattedTime = snapshot
    ? new Date(snapshot.fetched_at * 1000).toLocaleString()
    : '---';

  // 自動再生
  useEffect(() => {
    if (!isReplaying) {
      if (playTimerRef.current) clearInterval(playTimerRef.current);
      return;
    }
    playTimerRef.current = setInterval(() => {
      setReplayIndex(Math.min(replayIndex + 1, history.length - 1));
    }, 1000);
    return () => {
      if (playTimerRef.current) clearInterval(playTimerRef.current);
    };
  }, [isReplaying, replayIndex, history.length, setReplayIndex]);

  // インデックス変更時にエッジを更新
  useEffect(() => {
    const snap = history[replayIndex];
    if (snap) setEdges(snap.flows);
  }, [replayIndex, history, setEdges]);

  if (history.length === 0) return null;

  const goLive = () => {
    setReplaying(false);
    // ライブデータへの復帰はuseFlowDataが次ポーリングで行う
  };

  const handleSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    setReplayIndex(Number(e.target.value));
    if (!isReplaying) setReplaying(true);
  };

  return (
    <div className="flex items-center gap-2 px-4 h-16 bg-black/60 backdrop-blur-sm border-t border-white/10 shrink-0">
      {/* 前へ */}
      <button
        onClick={() => { setReplayIndex(Math.max(0, replayIndex - 1)); setReplaying(true); }}
        className="text-white/50 hover:text-white text-xs px-1"
      >
        ◀◀
      </button>

      {/* 再生/停止 */}
      <button
        onClick={() => setReplaying(!isReplaying)}
        className="text-white/70 hover:text-white text-xs px-2 py-1 border border-white/20 rounded"
      >
        {isReplaying ? '⏸' : '▶'}
      </button>

      {/* 次へ */}
      <button
        onClick={() => { setReplayIndex(Math.min(history.length - 1, replayIndex + 1)); setReplaying(true); }}
        className="text-white/50 hover:text-white text-xs px-1"
      >
        ▶▶
      </button>

      {/* スライダー */}
      <input
        type="range"
        min={0}
        max={history.length - 1}
        value={replayIndex}
        onChange={handleSlider}
        className="flex-1 accent-blue-400 cursor-pointer"
      />

      {/* 時刻表示 */}
      <span className="text-white/40 text-xs font-mono whitespace-nowrap hidden sm:block">
        {formattedTime}
      </span>

      {/* LIVEボタン */}
      <button
        onClick={goLive}
        className="text-xs px-2 py-1 bg-red-500/20 text-red-400 border border-red-500/40 rounded hover:bg-red-500/40 transition-colors"
      >
        LIVE
      </button>
    </div>
  );
}
