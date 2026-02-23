import { useEffect, useRef, useCallback } from 'react';
import { useFlowStore } from '../store/flowStore';
import { useAnimation } from '../hooks/useAnimation';
import { CURRENCIES } from '../lib/currencies';
import type { Particle, FlowEdge, NodePosition } from '../types';

const MAX_PARTICLES = 400;
const HIT_RADIUS_MOUSE = 36;
const HIT_RADIUS_TOUCH = 48;

function calcControlPoint(
  x1: number, y1: number,
  x2: number, y2: number,
  cx: number, cy: number,
) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = mx - cx;
  const dy = my - cy;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { cpx: mx, cpy: my };
  return {
    cpx: mx + (dx / len) * len * 0.35,
    cpy: my + (dy / len) * len * 0.35,
  };
}

function drawArrowhead(
  ctx: CanvasRenderingContext2D,
  cpx: number, cpy: number,
  destX: number, destY: number,
  color: string,
  opacity: number,
  volume: number,
  nodeRadius: number,
) {
  const dx = destX - cpx;
  const dy = destY - cpy;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  const nx = dx / len;
  const ny = dy / len;

  // ノード手前に矢印の先端を置く
  const tipX = destX - nx * (nodeRadius * 1.4);
  const tipY = destY - ny * (nodeRadius * 1.4);

  const arrowSize = 4 + volume * 5;
  const px = -ny;
  const py = nx;
  const alphaHex = Math.round(opacity * 255).toString(16).padStart(2, '0');

  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - nx * arrowSize + px * arrowSize * 0.5, tipY - ny * arrowSize + py * arrowSize * 0.5);
  ctx.lineTo(tipX - nx * arrowSize - px * arrowSize * 0.5, tipY - ny * arrowSize - py * arrowSize * 0.5);
  ctx.closePath();
  ctx.fillStyle = color + alphaHex;
  ctx.fill();
}

function quadraticPoint(t: number, x1: number, y1: number, cpx: number, cpy: number, x2: number, y2: number) {
  const mt = 1 - t;
  return {
    x: mt * mt * x1 + 2 * mt * t * cpx + t * t * x2,
    y: mt * mt * y1 + 2 * mt * t * cpy + t * t * y2,
  };
}

export default function ForexCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    edges: [] as FlowEdge[],
    particles: [] as Particle[],
    selectedNode: null as string | null,
    hoveredNode: null as string | null,
    secondaryNode: null as string | null,
    visibleCurrencies: new Set<string>(),
    showMajorOnly: false,
    showActiveOnly: false,
    width: 0,
    height: 0,
    nodes: [] as NodePosition[],
    time: 0,
  });

  const {
    edges, particles, selectedNode, hoveredNode, secondaryNode,
    visibleCurrencies, showMajorOnly, showActiveOnly,
    setSelectedNode, setHoveredNode, setSecondaryNode, setParticles, setHoveredEdge,
  } = useFlowStore();

  // stateRefを常に最新に保つ
  stateRef.current.edges = edges;
  stateRef.current.particles = particles;
  stateRef.current.selectedNode = selectedNode;
  stateRef.current.hoveredNode = hoveredNode;
  stateRef.current.secondaryNode = secondaryNode;
  stateRef.current.visibleCurrencies = visibleCurrencies;
  stateRef.current.showMajorOnly = showMajorOnly;
  stateRef.current.showActiveOnly = showActiveOnly;

  // Canvasサイズ管理
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    function resize() {
      if (!container || !canvas) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.scale(dpr, dpr);
      stateRef.current.width = w;
      stateRef.current.height = h;
      updateNodes(w, h);
    }

    function updateNodes(w: number, h: number) {
      const cx = w / 2;
      const cy = h / 2;
      const isDesktop = w >= 1024;
      const radius = Math.min(w, h) * (isDesktop ? 0.36 : 0.38);
      stateRef.current.nodes = CURRENCIES.map((currency, index) => {
        const angle = (index / CURRENCIES.length) * Math.PI * 2 - Math.PI / 2;
        return {
          id: currency.id,
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          angle,
          color: currency.color,
          name: currency.name,
        };
      });
    }

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    return () => observer.disconnect();
  }, []);

  // ノードヒットテスト
  const getHitNode = useCallback((x: number, y: number, hitRadius: number) => {
    const { nodes } = stateRef.current;
    for (const node of nodes) {
      if (Math.hypot(x - node.x, y - node.y) <= hitRadius) {
        return node.id;
      }
    }
    return null;
  }, []);

  // エッジヒットテスト（ライン上の点を近似）
  const getHitEdge = useCallback((x: number, y: number) => {
    const { edges, nodes, width, height } = stateRef.current;
    const cx = width / 2;
    const cy = height / 2;
    let closest: FlowEdge | null = null;
    let minDist = 12;

    for (const edge of edges) {
      const from = nodes.find(n => n.id === edge.from);
      const to = nodes.find(n => n.id === edge.to);
      if (!from || !to) continue;
      const { cpx, cpy } = calcControlPoint(from.x, from.y, to.x, to.y, cx, cy);
      for (let t = 0; t <= 1; t += 0.05) {
        const p = quadraticPoint(t, from.x, from.y, cpx, cpy, to.x, to.y);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < minDist) { minDist = d; closest = edge; }
      }
    }
    return closest;
  }, []);

  // マウスイベント
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = getHitNode(x, y, HIT_RADIUS_MOUSE);
      setHoveredNode(hit);
      if (!hit) {
        const edge = getHitEdge(x, y);
        setHoveredEdge(edge);
      } else {
        setHoveredEdge(null);
      }
    };

    const handleClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = getHitNode(x, y, HIT_RADIUS_MOUSE);
      if (hit) {
        const { selectedNode: sel, secondaryNode: sec } = stateRef.current;
        if (!sel) {
          setSelectedNode(hit);
        } else if (sel === hit) {
          setSelectedNode(null);
          setSecondaryNode(null);
        } else if (!sec) {
          setSecondaryNode(hit);
        } else {
          setSelectedNode(hit);
          setSecondaryNode(null);
        }
      } else {
        setSelectedNode(null);
        setSecondaryNode(null);
      }
    };

    canvas.addEventListener('mousemove', handleMove);
    canvas.addEventListener('click', handleClick);
    return () => {
      canvas.removeEventListener('mousemove', handleMove);
      canvas.removeEventListener('click', handleClick);
    };
  }, [getHitNode, getHitEdge, setHoveredNode, setHoveredEdge, setSelectedNode, setSecondaryNode]);

  // タッチイベント
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      const touch = e.touches[0];
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      const hit = getHitNode(x, y, HIT_RADIUS_TOUCH);
      setHoveredNode(hit);
    };

    const handleTouchEnd = (e: TouchEvent) => {
      e.preventDefault();
      const touch = e.changedTouches[0];
      const rect = canvas.getBoundingClientRect();
      const x = touch.clientX - rect.left;
      const y = touch.clientY - rect.top;
      const hit = getHitNode(x, y, HIT_RADIUS_TOUCH);
      if (hit) {
        const { selectedNode: sel, secondaryNode: sec } = stateRef.current;
        if (!sel) {
          setSelectedNode(hit);
        } else if (sel === hit) {
          setSelectedNode(null);
          setSecondaryNode(null);
        } else if (!sec) {
          setSecondaryNode(hit);
        } else {
          setSelectedNode(hit);
          setSecondaryNode(null);
        }
      } else {
        setSelectedNode(null);
        setSecondaryNode(null);
      }
    };

    canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', handleTouchStart);
      canvas.removeEventListener('touchend', handleTouchEnd);
    };
  }, [getHitNode, setHoveredNode, setSelectedNode, setSecondaryNode]);

  // アニメーションループ
  useAnimation((time) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const {
      edges, nodes, width, height,
      selectedNode: sel, hoveredNode: hov, secondaryNode: sec,
      visibleCurrencies, showMajorOnly, showActiveOnly,
    } = stateRef.current;

    stateRef.current.time = time;
    const cx = width / 2;
    const cy = height / 2;

    ctx.clearRect(0, 0, width, height);

    // 背景グリッド
    ctx.strokeStyle = 'rgba(255,255,255,0.02)';
    ctx.lineWidth = 1;
    const gridSize = 60;
    for (let x = 0; x < width; x += gridSize) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = 0; y < height; y += gridSize) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }

    // 中心オーブ
    const orbRadius = Math.min(width, height) * 0.06;
    const orbGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbRadius);
    orbGrad.addColorStop(0, 'rgba(120, 100, 255, 0.6)');
    orbGrad.addColorStop(0.5, 'rgba(60, 50, 180, 0.3)');
    orbGrad.addColorStop(1, 'rgba(0, 0, 50, 0)');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, orbRadius, 0, Math.PI * 2);
    ctx.fill();

    // フィルタ適用
    const filteredEdges = edges.filter(e => {
      if (!visibleCurrencies.has(e.from) || !visibleCurrencies.has(e.to)) return false;
      if (showMajorOnly && e.bisWeight < 0.2) return false;
      if (showActiveOnly && e.volume < 0.3) return false;
      return true;
    });

    // フローライン描画
    for (const edge of filteredEdges) {
      const fromNode = nodes.find(n => n.id === edge.from);
      const toNode = nodes.find(n => n.id === edge.to);
      if (!fromNode || !toNode) continue;

      const { cpx, cpy } = calcControlPoint(fromNode.x, fromNode.y, toNode.x, toNode.y, cx, cy);

      // 表示判定
      let opacity = 0.4;
      if (sel && sec) {
        // ペア強調モード
        const isPair = (edge.from === sel && edge.to === sec) || (edge.from === sec && edge.to === sel);
        opacity = isPair ? 0.9 : 0.05;
      } else if (sel) {
        opacity = (edge.from === sel || edge.to === sel) ? 0.7 : 0.1;
      } else if (hov) {
        opacity = (edge.from === hov || edge.to === hov) ? 0.7 : 0.15;
      }

      const fromColor = fromNode.color;
      const grad = ctx.createLinearGradient(fromNode.x, fromNode.y, toNode.x, toNode.y);
      grad.addColorStop(0, fromColor + Math.round(opacity * 255).toString(16).padStart(2, '0'));
      grad.addColorStop(1, toNode.color + Math.round(opacity * 0.3 * 255).toString(16).padStart(2, '0'));

      ctx.beginPath();
      ctx.moveTo(fromNode.x, fromNode.y);
      ctx.quadraticCurveTo(cpx, cpy, toNode.x, toNode.y);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1 + edge.volume * 6;
      ctx.stroke();

      // 矢印ヘッド（dominantDirの向きに描画）
      const nodeRadius = Math.min(width, height) * 0.028;
      const isForward = edge.dominantDir === 'forward';
      const destNode = isForward ? toNode : fromNode;
      const arrowColor = isForward ? fromNode.color : toNode.color;
      drawArrowhead(ctx, cpx, cpy, destNode.x, destNode.y, arrowColor, opacity, edge.volume, nodeRadius);
    }

    // パーティクル更新・描画
    const updatedParticles: Particle[] = [];
    for (const p of stateRef.current.particles) {
      const newT = p.t + p.speed;
      if (newT >= 1) continue;

      const pos = quadraticPoint(newT, p.fx, p.fy, p.cpx, p.cpy, p.tx, p.ty);
      const trailPos = quadraticPoint(Math.max(0, newT - 0.05), p.fx, p.fy, p.cpx, p.cpy, p.tx, p.ty);

      // トレイル
      ctx.beginPath();
      ctx.arc(trailPos.x, trailPos.y, p.size * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = p.color + '40';
      ctx.fill();

      // 本体
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color + Math.round(p.opacity * 255).toString(16).padStart(2, '0');
      ctx.fill();

      updatedParticles.push({ ...p, t: newT });
    }

    // 新しいパーティクル生成
    for (const edge of filteredEdges) {
      if (Math.random() > edge.volume * 0.4) continue;
      if (updatedParticles.length >= MAX_PARTICLES) break;

      const fromNode = nodes.find(n => n.id === edge.from);
      const toNode = nodes.find(n => n.id === edge.to);
      if (!fromNode || !toNode) continue;

      const isForward = edge.dominantDir === 'forward';
      const fx = isForward ? fromNode.x : toNode.x;
      const fy = isForward ? fromNode.y : toNode.y;
      const tx = isForward ? toNode.x : fromNode.x;
      const ty = isForward ? toNode.y : fromNode.y;
      const { cpx, cpy } = calcControlPoint(fx, fy, tx, ty, cx, cy);
      const startColor = isForward ? fromNode.color : toNode.color;

      updatedParticles.push({
        edge,
        t: 0,
        speed: 0.003 + Math.random() * 0.004,
        size: 1.5 + Math.random() * 2,
        opacity: 0.6 + Math.random() * 0.4,
        color: startColor,
        fx, fy, cpx, cpy, tx, ty,
      });
    }

    // MAX超過時は古いものを削除
    while (updatedParticles.length > MAX_PARTICLES) {
      updatedParticles.shift();
    }

    setParticles(updatedParticles);
    stateRef.current.particles = updatedParticles;

    // ノード描画
    const t = time * 0.001;
    for (const node of nodes) {
      const isSelected = node.id === sel || node.id === sec;
      const isHovered = node.id === hov;
      const isVisible = visibleCurrencies.has(node.id);

      if (!isVisible) {
        ctx.globalAlpha = 0.2;
      }

      const baseRadius = Math.min(width, height) * 0.028;
      const pulse = isSelected || isHovered
        ? baseRadius * 1.3 + Math.sin(t * 3 + node.angle * 2) * 2
        : baseRadius + Math.sin(t * 0.5 + node.angle * 2) * 1;

      // グロー
      if (isSelected || isHovered) {
        const glowGrad = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, pulse * 2.5);
        glowGrad.addColorStop(0, node.color + '60');
        glowGrad.addColorStop(1, node.color + '00');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(node.x, node.y, pulse * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // パルスリング
      const ringRadius = pulse * 1.6 + Math.sin(t * 0.8 + node.angle) * 4;
      ctx.beginPath();
      ctx.arc(node.x, node.y, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle = node.color + '30';
      ctx.lineWidth = 1;
      ctx.stroke();

      // ノード本体
      const nodeGrad = ctx.createRadialGradient(node.x - pulse * 0.3, node.y - pulse * 0.3, 0, node.x, node.y, pulse);
      nodeGrad.addColorStop(0, node.color + 'ff');
      nodeGrad.addColorStop(0.6, node.color + 'cc');
      nodeGrad.addColorStop(1, node.color + '88');
      ctx.fillStyle = nodeGrad;
      ctx.beginPath();
      ctx.arc(node.x, node.y, pulse, 0, Math.PI * 2);
      ctx.fill();

      // テキスト
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 10px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(node.id, node.x, node.y);

      ctx.globalAlpha = 1;
    }
  });

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      style={{ touchAction: 'none' }}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full"
        style={{ background: 'transparent' }}
      />
    </div>
  );
}
