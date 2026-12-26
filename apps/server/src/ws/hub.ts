import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { WsEvent } from '@kid-director/shared';

interface ClientMeta {
  ws: WebSocket;
  sessionId: string;
}

/**
 * 教室实时广播中心：毫秒级同步锁屏、角色互换、严审放行、助教代打字与大屏贴纸
 */
export class ClassroomWsHub {
  private readonly rooms = new Map<string, Set<ClientMeta>>();
  private wss: WebSocketServer | null = null;

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url ?? '/ws', 'http://localhost');
      const sessionId = url.searchParams.get('sessionId')?.trim() || 'sess_demo';
      const client: ClientMeta = { ws, sessionId };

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

  private safeSend(ws: WebSocket, event: WsEvent): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(event));
    }
  }

  close(): void {
    this.wss?.close();
    this.rooms.clear();
  }
}
