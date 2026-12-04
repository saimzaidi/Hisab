import { useEffect, useRef } from 'react';

interface GroupRealtimeEvent {
  type: 'group:changed';
  groupId: number;
  event: string;
  actorName?: string;
  actorId?: number;
}

export function useGroupRealtime(params: {
  groupId: number | null;
  getToken: () => Promise<string | null>;
  onGroupEvent: (evt: GroupRealtimeEvent) => void;
}) {
  const { groupId, getToken, onGroupEvent } = params;
  const onEventRef = useRef(onGroupEvent);
  onEventRef.current = onGroupEvent;

  useEffect(() => {
    if (!groupId) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const connect = async () => {
      if (cancelled) return;
      const token = await getToken();
      if (!token || cancelled) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;

      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }

      ws.onopen = () => {
        attempts = 0;
        ws?.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(msg.data as string) as {
            type?: string;
            groupId?: number;
            event?: string;
            actorName?: string;
            actorId?: number;
          };

          if (parsed.type === 'auth:ok') {
            ws?.send(JSON.stringify({ type: 'subscribe', groupId }));
            return;
          }

          if (parsed.type === 'group:changed' && parsed.groupId === groupId) {
            onEventRef.current(parsed as GroupRealtimeEvent);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        attempts += 1;
        if (attempts > 3) return;
        const delay = Math.min(1000 * Math.pow(2, attempts), 15000);
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'unsubscribe', groupId }));
        }
        ws.close();
      }
    };
  }, [groupId, getToken]);
}
