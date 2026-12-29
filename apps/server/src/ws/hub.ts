import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import type { WsEvent } from '@kid-director/shared';

export type WsViewerRole = 'teacher' | 'student' | 'screen';

interface ClientMeta {
  ws: WebSocket;
  sessionId: string;
  viewer: WsViewerRole;
}

/**
 * Product A 教室实时广播中心（/ws）：支持 noServer 统一 Upgrade 路由分发与按视角字段裁剪
 */
export class ClassroomWsHub {
  private readonly rooms = new Map<string, Set<ClientMeta>>();
  private readonly wss = new WebSocketServer({ noServer: true });

  constructor() {
    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url ?? '/ws', 'http://localhost');
      const sessionId = url.searchParams.get('sessionId')?.trim() || 'sess_demo';
      const rawViewer = url.searchParams.get('viewer')?.trim();
      const viewer: WsViewerRole =
        rawViewer === 'teacher' || rawViewer === 'screen' ? rawViewer : 'student';
      const client: ClientMeta = { ws, sessionId, viewer };

      let set = this.rooms.get(sessionId);
      if (!set) {
        set = new Set<ClientMeta>();
        this.rooms.set(sessionId, set);
      }
      set.add(client);

      const welcome: WsEvent = {
        type: 'connected',
        sessionId,
        timestamp: new Date().toISOString(),
      };
      this.safeSend(ws, welcome);

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(String(raw)) as { type?: string };
          if (parsed.type === 'ping') {
            ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          }
        } catch {
          // 忽略非 JSON 控制帧
        }
      });

      ws.on('close', () => {
        set?.delete(client);
        if (set && set.size === 0) {
          this.rooms.delete(sessionId);
        }
      });

      ws.on('error', () => {
        set?.delete(client);
      });
    });
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.wss.emit('connection', ws, req);
    });
  }

  broadcast(sessionId: string, event: WsEvent): void {
    const clients = this.rooms.get(sessionId);
    if (!clients || clients.size === 0) return;

    const payload = JSON.stringify(event);
    for (const client of clients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(payload);
      }
    }
  }

  broadcastByViewer(sessionId: string, makeEvent: (viewer: WsViewerRole) => WsEvent): void {
    const clients = this.rooms.get(sessionId);
    if (!clients || clients.size === 0) return;

    const cache = new Map<WsViewerRole, string>();
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      let payload = cache.get(client.viewer);
      if (!payload) {
        payload = JSON.stringify(makeEvent(client.viewer));
        cache.set(client.viewer, payload);
      }
      client.ws.send(payload);
    }
  }

  private safeSend(ws: WebSocket, event: WsEvent): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }

  close(): void {
    this.wss.close();
    this.rooms.clear();
  }
}
