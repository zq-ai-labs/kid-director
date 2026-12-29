'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, QrCode } from 'lucide-react';
import { api } from '@/lib/api';
import { getPortalDef, isDedicatedPortMode, type ModulePortalKey } from '@/lib/portals';

interface QrCodeCardProps {
  path: string;
  portal?: ModulePortalKey;
  title: string;
  subtitle?: string;
  size?: number;
  dark?: boolean;
}

/**
 * 离线原生 QR 二维码卡片（零外部图片依赖）：
 * - 自动将 localhost 替换为当前主讲电脑局域网 IP，教室同 Wi-Fi 平板/手机即扫即开
 * - 如配置 NEXT_PUBLIC_PUBLIC_ORIGIN 则优先使用公网域名
 */
export function QrCodeCard({
  path,
  portal,
  title,
  subtitle,
  size = 156,
  dark = false,
}: QrCodeCardProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string>('');
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const resolve = async () => {
      const publicOrigin = process.env.NEXT_PUBLIC_PUBLIC_ORIGIN?.trim();
      let origin = publicOrigin || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');

      // 如果当前运行在独立模块端口 (3100-3105) 且声明了目标 portal，将二维码映射到对应模块端口
      if (!publicOrigin && portal && typeof window !== 'undefined' && isDedicatedPortMode()) {
        const targetPort = getPortalDef(portal).port;
        origin = `${window.location.protocol}//${window.location.hostname}:${targetPort}`;
      }

      if (!publicOrigin && typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
        try {
          const info = await api.getNetworkInfo();
          if (info.primaryLanIp && info.primaryLanIp !== 'localhost') {
            const targetPort = portal && isDedicatedPortMode()
              ? `:${getPortalDef(portal).port}`
              : window.location.port
                ? `:${window.location.port}`
                : '';
            origin = `${window.location.protocol}//${info.primaryLanIp}${targetPort}`;
          }
        } catch {
          // 保持当前 origin
        }
      }

      const fullUrl = `${origin.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
      if (!active) return;
      setResolvedUrl(fullUrl);

      try {
        const png = await QRCode.toDataURL(fullUrl, {
          width: size * 2,
          margin: 1,
          errorCorrectionLevel: 'M',
          color: {
            dark: '#18181B',
            light: '#FFFFFF',
          },
        });
        if (active) setDataUrl(png);
      } catch {
        // 忽略编码失败
      }
    };

    void resolve();
    return () => {
      active = false;
    };
  }, [path, portal, size]);

  const handleCopy = async () => {
    if (!resolvedUrl || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(resolvedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略剪贴板权限拒绝
    }
  };

  const displayLinkLabel = (() => {
    if (!resolvedUrl) return '安全加密链接准备中...';
    try {
      const parsed = new URL(resolvedUrl);
      const isRawIpOrLocal =
        /^(\d{1,3}\.){3}\d{1,3}$/.test(parsed.hostname) || parsed.hostname === 'localhost';
      if (isRawIpOrLocal) {
        return `微信扫码即开 · 路径 ${parsed.pathname}`;
      }
      return `${parsed.host}${parsed.pathname}`;
    } catch {
      return `微信扫码即开 · ${path}`;
    }
  })();

  return (
    <div
      className={`rounded-2xl border p-4 flex flex-col items-center text-center gap-3 ${
        dark
          ? 'bg-white/[0.05] border-white/15 text-white'
          : 'bg-[var(--bg)] border-[var(--border)] text-[var(--ink)]'
      }`}
    >
      <div className="w-full flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold flex items-center gap-1.5">
          <QrCode className="w-3.5 h-3.5 text-[#E06D3B]" />
          {title}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className={`px-2 py-0.5 rounded-lg text-[11px] inline-flex items-center gap-1 transition ${
            dark ? 'bg-white/10 hover:bg-white/15 text-white' : 'bg-white border border-[var(--border)] hover:border-[#E06D3B]'
          }`}
        >
          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? '已复制' : '复制链接'}</span>
        </button>
      </div>

      <div
        className="rounded-2xl bg-white p-2.5 shadow-sm border border-zinc-200 flex items-center justify-center"
        style={{ width: size + 20, height: size + 20 }}
      >
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={title}
            width={size}
            height={size}
            className="w-full h-full object-contain rounded-lg"
          />
        ) : (
          <span className="text-[11px] text-zinc-400">生成二维码...</span>
        )}
      </div>

      <div className="space-y-1 max-w-full">
        {subtitle && (
          <div className={`text-xs font-medium ${dark ? 'text-slate-100' : 'text-[var(--muted)]'}`}>
            {subtitle}
          </div>
        )}
        <div
          className={`text-[11px] font-mono break-all px-2 ${
            dark ? 'text-slate-300' : 'text-slate-500'
          }`}
        >
          {displayLinkLabel}
        </div>
      </div>
    </div>
  );
}
