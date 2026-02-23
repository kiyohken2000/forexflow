import { useEffect } from 'react';
import { useFlowStore } from '../store/flowStore';
import type { FlowEdge, HistorySnapshot } from '../types';

const POLL_INTERVAL = 15 * 60 * 1000; // 15分

export function useFlowData() {
  const {
    setEdges, setLoading, setError, setLastUpdated,
    setHistory, isReplaying,
  } = useFlowStore();

  useEffect(() => {
    async function fetchFlows() {
      if (isReplaying) return;

      try {
        const res = await fetch('/api/flows');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: FlowEdge[] = await res.json();
        setEdges(data);
        setError(null);
        setLastUpdated(Date.now());
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch flows');
      } finally {
        setLoading(false);
      }
    }

    async function fetchHistory() {
      try {
        const res = await fetch('/api/flows/history');
        if (!res.ok) return;
        const data: HistorySnapshot[] = await res.json();
        setHistory(data);
      } catch {
        // ヒストリー取得失敗は無視
      }
    }

    setLoading(true);
    fetchFlows();
    fetchHistory();

    const id = setInterval(() => {
      fetchFlows();
    }, POLL_INTERVAL);

    return () => clearInterval(id);
  }, [isReplaying, setEdges, setError, setHistory, setLastUpdated, setLoading]);
}
