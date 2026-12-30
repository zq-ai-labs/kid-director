import crypto from 'node:crypto';

interface ParentGrant {
  token: string;
  profileId: string;
  expiresAt: number;
}

/**
 * 家长 PIN 鉴权短时限令牌管理器（15 分钟自动失效 + 失败限速保护，不落盘明文凭证）
 */
export class ParentAuthTokenStore {
  private readonly grants = new Map<string, ParentGrant>();
  private readonly failedAttempts = new Map<string, number[]>();
  private readonly ttlMs = 15 * 60 * 1000;
  private readonly rateWindowMs = 5 * 60 * 1000;
  private readonly maxFailuresPerWindow = 5;

  checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const list = (this.failedAttempts.get(key) ?? []).filter((ts) => now - ts < this.rateWindowMs);
    this.failedAttempts.set(key, list);
    if (list.length >= this.maxFailuresPerWindow) {
      const oldest = list[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((this.rateWindowMs - (now - oldest)) / 1000));
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const list = (this.failedAttempts.get(key) ?? []).filter((ts) => now - ts < this.rateWindowMs);
    list.push(now);
    this.failedAttempts.set(key, list);
  }

  clearFailures(key: string): void {
    this.failedAttempts.delete(key);
  }

  issue(profileId: string): { token: string; expiresAt: string } {
    this.prune();
    const token = `pt_${crypto.randomBytes(20).toString('hex')}`;
    const expiresAt = Date.now() + this.ttlMs;
    this.grants.set(token, { token, profileId, expiresAt });
    return { token, expiresAt: new Date(expiresAt).toISOString() };
  }

  verify(token: string | undefined | null, expectedProfileId: string): boolean {
    if (!token) return false;
    this.prune();
    const grant = this.grants.get(token);
    if (!grant) return false;
    return grant.profileId === expectedProfileId && grant.expiresAt > Date.now();
  }

  private prune(): void {
    const now = Date.now();
    for (const [k, v] of this.grants.entries()) {
      if (v.expiresAt <= now) {
        this.grants.delete(k);
      }
    }
  }
}

export function hashParentPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyParentPinHash(pin: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(pin, salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}
