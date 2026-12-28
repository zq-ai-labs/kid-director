import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import {
  RT_AUDIO_FRAME_KIND,
  RT_VOICE_SUBPROTOCOL,
  decodeRtAudioFrame,
  type RtClientControlMessage,
  type RtServerControlMessage,
} from '@kid-director/shared';
import type { RtVoiceCoordinator, RtSessionTransportSink } from './coordinator.js';

/**
 * 音控主通道：WS /api/rt-voice/v1/stream/rt
 * - accept(subprotocol="voice.v1") 前强检 Host/Origin + 一次性 ticket.<32hex>（防 CSWSH）
 * - 开启 TCP_NODELAY 保证 40ms PCM 音频帧与控制 JSON 同序低延迟
 */
export class RtVoiceWsTransport {
  private readonly wss: WebSocketServer;

  constructor(private readonly coordinator: RtVoiceCoordinator) {
    this.wss = new WebSocketServer({
      noServer: true,
      handleProtocols: (protocols) => (protocols.has(RT_VOICE_SUBPROTOCOL) ? RT_VOICE_SUBPROTOCOL : false),
    });
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    const check = this.coordinator.ticketStore.verifyAndConsumeUpgrade(req, 'rt');
    if (!check.ok) {
      const statusText =
        check.statusCode === 401
          ? 'Unauthorized'
          : check.statusCode === 403
            ? 'Forbidden'
            : 'Bad Request';
      socket.write(
        `HTTP/1.1 ${check.statusCode} ${statusText}\r\nContent-Type: application/json; charset=utf-8\r\nConnection: close\r\n\r\n${JSON.stringify(
          { error: check.message, code: check.code }
        )}`
      );
      socket.destroy();
      return;
    }

    // 启用 TCP_NODELAY 消除 Nagle 延迟
    if ('setNoDelay' in socket && typeof (socket as { setNoDelay?: (v: boolean) => void }).setNoDelay === 'function') {
      (socket as { setNoDelay: (v: boolean) => void }).setNoDelay(true);
    }

    const { sessionId, leaseId } = check.record;
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.bindSocket(ws, sessionId, leaseId);
    });
  }

  close(): void {
    for (const client of this.wss.clients) {
      try {
        client.close(1001, 'SERVER_SHUTDOWN');
      } catch {
        // ignore
      }
    }
    this.wss.close();
  }

  private bindSocket(ws: WebSocket, sessionId: string, leaseId: string): void {
    const sink: RtSessionTransportSink = {
      sendControl: (msg: RtServerControlMessage) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      },
      sendAudioBinary: (frame: Uint8Array) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(frame, { binary: true });
        }
      },
      close: (code = 1000, reason = 'CLOSED') => {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(code, reason);
        }
      },
    };

    const attached = this.coordinator.attachTransport(sessionId, leaseId, sink);
    if (!attached) {
      ws.close(4004, 'SESSION_OR_LEASE_INVALID');
      return;
    }

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        const bytes =
          data instanceof Buffer
            ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : Array.isArray(data)
              ? new Uint8Array(Buffer.concat(data))
              : new Uint8Array(data as ArrayBuffer);
        const frame = decodeRtAudioFrame(bytes);
        if (!frame || frame.kind !== RT_AUDIO_FRAME_KIND.UPLINK_PCM16_16K) return;
        this.coordinator.handleUplinkAudioFrame(sessionId, frame.audioEpoch, frame.payload, frame.isLast);
        return;
      }

      try {
        const msg = JSON.parse(String(data)) as RtClientControlMessage;
        this.coordinator.handleClientControl(sessionId, msg);
      } catch {
        sink.sendControl({ type: 'error', code: 'INVALID_JSON', message: '无法解析控制消息 JSON' });
      }
    });

    ws.on('close', () => {
      this.coordinator.detachTransport(sessionId, sink);
    });
  }
}
