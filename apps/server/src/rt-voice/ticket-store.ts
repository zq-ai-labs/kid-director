import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { RT_VOICE_SUBPROTOCOL } from '@kid-director/shared';

export interface RtWsTicketRecord {
  ticket: string;
  sessionId: string;
  leaseId: string;
  channel: 'rt' | 'vision';
  createdAtMs: number;
  expiresAtMs: number;
  consumed: boolean;
}

const DEFAULT_TICKET_TTL_MS = 30_000;

/**
 * 一次性 WS 票据存储 + 精确 Host / Origin / Subprotocol 强校验（防 CSWSH）
 * 严格遵循 V2 第 5.1 节：accept(subprotocol="voice.v1") 前强检并原子核销 32 位 hex 票据
 */
export class RtWsTicketStore {
  private readonly tickets = new Map<string, RtWsTicketRecord>();

  constructor(private readonly allowedOrigins: string[] = []) {}

  issue(params: { sessionId: string; leaseId: string; channel?: 'rt' | 'vision'; ttlMs?: number }): RtWsTicketRecord {
    this.pruneExpired();
    const ticket = crypto.randomBytes(16).toString('hex'); // 32 位 hex
    const now = Date.now();
    const record: RtWsTicketRecord = {
      ticket,
      sessionId: params.sessionId,
      leaseId: params.leaseId,
      channel: params.channel ?? 'rt',
      createdAtMs: now,
      expiresAtMs: now + (params.ttlMs ?? DEFAULT_TICKET_TTL_MS),
      consumed: false,
    };
    this.tickets.set(ticket, record);
    return record;
  }

  /**
   * 原子校验 Origin + Subprotocol + 一次性票据并立即核销，防止重放攻击
   */
  verifyAndConsumeUpgrade(
    req: IncomingMessage,
    expectedChannel: 'rt' | 'vision' = 'rt'
  ): { ok: true; record: RtWsTicketRecord } | { ok: false; statusCode: number; code: string; message: string } {
    this.pruneExpired();

    // 1. 强检 Host 与 Origin（允许同源、localhost/内网局域网或显式白名单）
    const originHeader = req.headers.origin;
    const hostHeader = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host || '';
    if (originHeader) {
      if (!this.isOriginAllowed(originHeader, hostHeader)) {
        return {
          ok: false,
          statusCode: 403,
          code: 'ORIGIN_FORBIDDEN',
          message: `拒绝跨站 WebSocket 握手：非法 Origin (${originHeader})`,
        };
      }
    }

    // 2. 强检子协议 voice.v1 + ticket.<32位hex>
    const protoRaw = String(req.headers['sec-websocket-protocol'] ?? '');
    const protocols = protoRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (!protocols.includes(RT_VOICE_SUBPROTOCOL)) {
      return {
        ok: false,
        statusCode: 400,
        code: 'SUBPROTOCOL_REQUIRED',
        message: `必须声明子协议 ${RT_VOICE_SUBPROTOCOL}`,
      };
    }

    const ticketProto = protocols.find((p) => p.startsWith('ticket.'));
    const ticket = ticketProto ? ticketProto.slice('ticket.'.length) : '';
    if (!/^[a-f0-9]{32}$/.test(ticket)) {
      return {
        ok: false,
        statusCode: 401,
        code: 'TICKET_MALFORMED',
        message: '缺少合法的 32 位一次性票据（ticket.<32hex>）',
      };
    }

    // 3. 原子核销一次性票据
    const record = this.tickets.get(ticket);
    if (!record) {
      return {
        ok: false,
        statusCode: 401,
        code: 'TICKET_INVALID',
        message: '一次性票据无效或已过期',
      };
    }
    if (record.consumed) {
      this.tickets.delete(ticket);
      return {
        ok: false,
        statusCode: 401,
        code: 'TICKET_REPLAYED',
        message: '一次性票据已被消费，禁止重放',
      };
    }
    if (Date.now() > record.expiresAtMs) {
      this.tickets.delete(ticket);
      return {
        ok: false,
        statusCode: 401,
        code: 'TICKET_EXPIRED',
        message: '一次性票据已超 30 秒有效期，请重新签发',
      };
    }
    if (record.channel !== expectedChannel) {
      return {
        ok: false,
        statusCode: 403,
        code: 'TICKET_CHANNEL_MISMATCH',
        message: `票据通道不匹配（期望 ${expectedChannel}）`,
      };
    }

    record.consumed = true;
    this.tickets.delete(ticket);
    return { ok: true, record };
  }

  revokeForSession(sessionId: string): void {
    for (const [k, rec] of this.tickets.entries()) {
      if (rec.sessionId === sessionId) {
        this.tickets.delete(k);
      }
    }
  }

  private isOriginAllowed(origin: string, hostHeader: string): boolean {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      return false;
    }

    // 允许显式白名单（含 *）
    if (this.allowedOrigins.includes('*') || this.allowedOrigins.includes(origin)) {
      return true;
    }

    // 允许同 Host（支持 80/443 与 3100-3105 独立隔离端口同主机名）
    const cleanHost = hostHeader.split(',')[0]?.trim() || '';
    const reqHostname = cleanHost.replace(/:\d+$/, '').toLowerCase();
    if (reqHostname && parsed.hostname.toLowerCase() === reqHostname) {
      return true;
    }

    // 允许本机与局域网教室平板地址
    if (
      /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(
        parsed.hostname
      )
    ) {
      return true;
    }

    return false;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [k, rec] of this.tickets.entries()) {
      if (rec.consumed || now > rec.expiresAtMs) {
        this.tickets.delete(k);
      }
    }
  }
}
