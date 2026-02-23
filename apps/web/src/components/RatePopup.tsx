import { useEffect, useRef, useState } from 'react';
import { useFlowStore } from '../store/flowStore';
import type { PairDetail } from '../types';
import { getCurrencyColor } from '../lib/currencies';

function getSessionName(utcHour: number): { name: string; color: string } {
  if (utcHour >= 0 && utcHour < 8) return { name: 'Tokyo', color: '#ff6b9d' };
  if (utcHour >= 8 && utcHour < 16) return { name: 'London', color: '#ffd93d' };
  if (utcHour >= 13 && utcHour < 21) return { name: 'New York', color: '#00d4ff' };
  return { name: 'Off-peak', color: '#888' };
}

function drawMiniChart(canvas: HTMLCanvasElement, rates: number[], color: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx || rates.length < 2) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const range = max - min || 1;

  ctx.beginPath();
  rates.forEach((r, i) => {
    const x = (i / (rates.length - 1)) * w;
    const y = h - ((r - min) / range) * h * 0.8 - h * 0.1;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 塗りつぶし
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fillStyle = color + '20';
  ctx.fill();
}

interface Props {
  pairKey: string;
  position?: { x: number; y: number };
  onClose: () => void;
}

export default function RatePopup({ pairKey, position, onClose }: Props) {
  const { edges } = useFlowStore();
  const [detail, setDetail] = useState<PairDetail | null>(null);
  const chartRef = useRef<HTMLCanvasElement>(null);

  const edge = edges.find(e =>
    `${e.from}/${e.to}` === pairKey || `${e.to}/${e.from}` === pairKey
  );

  useEffect(() => {
    if (!pairKey) return;
    const pair = pairKey.replace('/', '');
    fetch(`/api/flows/${pair}`)
      .then(r => r.ok ? r.json() : null)
      .then((d: PairDetail | null) => setDetail(d))
      .catch(() => null);
  }, [pairKey]);

  useEffect(() => {
    if (!chartRef.current || !detail?.rateHistory) return;
    const rates = detail.rateHistory.map(r => r.rate);
    const color = edge ? getCurrencyColor(edge.from) : '#7c6fff';
    drawMiniChart(chartRef.current, rates, color);
  }, [detail, edge]);

  if (!edge) return null;

  const utcHour = new Date().getUTCHours();
  const session = getSessionName(utcHour);
  const fromColor = getCurrencyColor(edge.from);
  const isGain = edge.dominantDir === 'forward';

  // 画面端での自動反転（デスクトップのみ）
  const style: React.CSSProperties = { zIndex: 50 };
  if (position) {
    const right = window.innerWidth - position.x < 280;
    const bottom = window.innerHeight - position.y < 200;
    style.position = 'fixed';
    style.left = right ? position.x - 260 : position.x + 16;
    style.top = bottom ? position.y - 200 : position.y + 16;
  } else {
    style.position = 'fixed';
    style.top = 64;
    style.left = '50%';
    style.transform = 'translateX(-50%)';
  }

  return (
    <div
      className="w-64 bg-gray-900/95 backdrop-blur border border-white/10 rounded-lg p-3 shadow-2xl"
      style={style}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full" style={{ background: fromColor }} />
          <span className="text-white font-mono font-bold text-sm">{edge.from} / {edge.to}</span>
        </div>
        <button onClick={onClose} className="text-white/30 hover:text-white/70 text-lg leading-none">×</button>
      </div>

      <div className="flex items-baseline gap-2 mb-3">
        <span className="text-white font-mono text-lg">{edge.rate.toFixed(4)}</span>
        <span className={`text-sm font-mono ${isGain ? 'text-green-400' : 'text-red-400'}`}>
          {isGain ? '▲' : '▼'} {isGain ? '+' : '-'}{(edge.changeRate * 100).toFixed(3)}%
        </span>
        <span className="text-white/30 text-xs">(5m)</span>
      </div>

      {/* ミニチャート */}
      <div className="mb-3 bg-white/5 rounded overflow-hidden">
        <canvas ref={chartRef} width={224} height={48} className="w-full" />
      </div>

      <div className="space-y-1.5">
        <div className="flex justify-between text-xs">
          <span className="text-white/40">Volume</span>
          <div className="flex items-center gap-1 w-28">
            <div className="flex-1 h-1.5 bg-white/10 rounded">
              <div className="h-full bg-blue-400 rounded" style={{ width: `${edge.volume * 100}%` }} />
            </div>
            <span className="text-white/60">{Math.round(edge.volume * 100)}%</span>
          </div>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-white/40">BIS weight</span>
          <span className="text-white/60 font-mono">{edge.bisWeight.toFixed(2)}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-white/40">Session</span>
          <span className="font-mono" style={{ color: session.color }}>{session.name}</span>
        </div>
      </div>
    </div>
  );
}
