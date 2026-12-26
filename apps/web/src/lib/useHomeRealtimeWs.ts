'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HomeClientWsMessage, HomeServerWsEvent } from '@kid-director/shared';
import { getHomeWsUrl } from './api';

export interface HomeWsStatus {
  connected: boolean;
  protocol: 'qwen-omni-realtime-proxy' | 'mock-realtime-loop';
  upstreamConnected: boolean;
  reconnecting: boolean;
  detail: string;
}

/**
 * Product B 居家 1 对 1 全双工 WebSocket Hook（/ws/home）
 * 支持断线自动重连、在线心跳上报、文字/草图帧/工具派发/打断指令发送
 */
export function useHomeRealtimeWs(
  profileCode: string,
  onEvent: (ev: HomeServerWsEvent) => void
) {
  const [status, setStatus] = useState<HomeWsStatus>({
    connected: false,
    protocol: 'mock-realtime-loop',
    upstreamConnected: false,
    reconnecting: false,
    detail: '正在建立安全伴学通道...',
  });

  const wsRef = useRef<WebSocket | null>(null);
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (disposed) return;
      let ws: WebSocket;
      try {
        ws = new WebSocket(getHomeWsUrl(profileCode));
      } catch {
        reconnectTimer = setTimeout(connect, 2500);
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setStatus((prev) => ({ ...prev, connected: true, reconnecting: false }));
        // 每 30 秒向服务端真实累计居家护眼伴学时长并校验熔断
        heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            const hb: HomeClientWsMessage = { type: 'home:heartbeat', deltaSec: 30 };
            ws.send(JSON.stringify(hb));
          }
        }, 30_000);
      };

      ws.onmessage = (raw) => {
        try {
          const ev = JSON.parse(String(raw.data)) as HomeServerWsEvent;
          if (ev.type === 'pong') return;
          if (ev.type === 'home:connected') {
            setStatus({
              connected: true,
              protocol: ev.protocol,
              upstreamConnected: ev.upstreamConnected,
              reconnecting: ev.reconnecting,
              detail:
                ev.protocol === 'qwen-omni-realtime-proxy'
                  ? 'Qwen Omni Realtime 安全代理已连接'
                  : '本地安全伴学全双工回路在线',
            });
          } else if (ev.type === 'home:realtime_status') {
            setStatus((prev) => ({
              ...prev,
              upstreamConnected: ev.upstreamConnected,
              reconnecting: ev.reconnecting,
              detail: ev.detail,
            }));
          }
          handlerRef.current(ev);
        } catch {
          // 忽略非标准帧
        }
      };

      ws.onclose = () => {
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        if (wsRef.current === ws) wsRef.current = null;
        if (!disposed) {
          setStatus((prev) => ({
            ...prev,
            connected: false,
            reconnecting: true,
            detail: '伴学连接断开，正在自动重连...',
          }));
          reconnectTimer = setTimeout(connect, 2200);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [profileCode]);

  const send = useCallback((msg: HomeClientWsMessage): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  return { status, send };
}
