'use client';

import { useEffect, useRef, useState } from 'react';
import type { WsEvent } from '@kid-director/shared';
import { getWsUrl } from './api';

export function useClassroomWs(
  sessionId: string | undefined,
  onEvent: (ev: WsEvent) => void,
  viewer: 'teacher' | 'student' | 'screen' = 'student'
) {
  const [connected, setConnected] = useState(false);
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    if (!sessionId) return;
    let disposed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(getWsUrl(sessionId, viewer));
      } catch {
        reconnectTimer = setTimeout(connect, 2500);
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        setConnected(true);
        pingTimer = setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as WsEvent | { type: 'pong' };
          if (parsed.type === 'pong') return;
          handlerRef.current(parsed);
        } catch {
          // 忽略无法解析的帧
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (pingTimer) clearInterval(pingTimer);
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 2200);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      ws?.close();
    };
  }, [sessionId, viewer]);

  return { connected };
}
