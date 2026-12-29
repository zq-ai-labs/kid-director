import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const ALLOWED_AUDIO_MIME: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
};

export interface StoredMedia {
  url: string;
  filename: string;
  bytes: number;
}

export class LocalMediaStorage {
  constructor(private readonly uploadsDir: string) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  saveDataUrl(dataUrl: string, kind: 'image' | 'audio', prefix: string): StoredMedia {
    const match = dataUrl.match(/^data:([^;,]+)(?:;[^,]*)?;base64,(.+)$/);
    if (!match) {
      throw new Error('媒体数据格式无效，需为 Base64 Data URL');
    }

    const mime = match[1]!.toLowerCase();
    const base64Body = match[2]!;
    const table = kind === 'image' ? ALLOWED_IMAGE_MIME : ALLOWED_AUDIO_MIME;
    const ext = table[mime];
    if (!ext) {
      throw new Error(`不支持的媒体类型: ${mime}`);
    }

    const buf = Buffer.from(base64Body, 'base64');
    const maxBytes = kind === 'image' ? 8 * 1024 * 1024 : 5 * 1024 * 1024;
    if (buf.length === 0 || buf.length > maxBytes) {
      throw new Error(`文件大小超出限制（最大 ${Math.round(maxBytes / 1024 / 1024)} MB）`);
    }

    const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
    const filename = `${safePrefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}${ext}`;
    const targetPath = path.join(this.uploadsDir, filename);
    fs.writeFileSync(targetPath, buf);

    return {
      url: `/uploads/${filename}`,
      filename,
      bytes: buf.length,
    };
  }

  resolveSafeFile(filename: string): { fullPath: string; contentType: string } | null {
    const clean = path.basename(filename);
    if (clean !== filename || clean.startsWith('.')) return null;
    const fullPath = path.join(this.uploadsDir, clean);
    if (!fs.existsSync(fullPath)) return null;

    const ext = path.extname(clean).toLowerCase();
    const contentTypeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.webm': 'audio/webm',
      '.ogg': 'audio/ogg',
      '.wav': 'audio/wav',
      '.m4a': 'audio/mp4',
      '.mp3': 'audio/mpeg',
    };

    return {
      fullPath,
      contentType: contentTypeMap[ext] ?? 'application/octet-stream',
    };
  }

  deleteByUrl(url?: string | null): boolean {
    if (!url || !url.startsWith('/uploads/')) return false;
    const rawName = url.slice('/uploads/'.length);
    const clean = path.basename(rawName);
    if (!clean || clean !== rawName || clean.startsWith('.')) return false;
    const fullPath = path.join(this.uploadsDir, clean);
    if (!fs.existsSync(fullPath)) return false;
    try {
      fs.unlinkSync(fullPath);
      return true;
    } catch {
      return false;
    }
  }
}
