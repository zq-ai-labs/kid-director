#!/usr/bin/env node
/**
 * KidDirector 多端口 + 路径双轨隔离反向代理网关（零第三方依赖）
 *
 * 架构说明：
 * 1. 6 个独立模块端口（默认 3100-3105），严格按模块隔离路由，跨模块访问直接返回 403：
 *    - :3100  管理台       (Admin Hub)       -> /admin
 *    - :3101  学生创作端   (Student Studio)  -> /s/*  (根路径跳转 /s/8429)
 *    - :3102  教师中控台   (Teacher Console) -> /t/*  (根路径跳转 /t/sess_demo)
 *    - :3103  教室大屏展厅 (Gallery Screen)  -> /screen/* (根路径跳转 /screen/sess_demo)
 *    - :3104  家长作品档案 (Parent Archive)  -> /p/*  (根路径跳转 /p/SZ-028)
 *    - :3105  居家 1对1 端 (Home Companion)  -> /home
 * 2. 主入口端口（默认 80，环境变量 GATEWAY_MAIN_PORT，设为 0 可关闭）：
 *    - 提供 6 个独立入口路径：/admin、/student、/teacher、/screen、/parent、/home
 *    - 统一反代 /api/*、/uploads/*、/ws、/ws/home 至后端 :3001，零 CORS、无需公网暴露 3001 端口
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';

const BIND_HOST = process.env.GATEWAY_HOST || '0.0.0.0';
const WEB_HOST = process.env.WEB_UPSTREAM_HOST || '127.0.0.1';
const WEB_PORT = Number(process.env.WEB_UPSTREAM_PORT || 3000);
const API_HOST = process.env.API_UPSTREAM_HOST || '127.0.0.1';
const API_PORT = Number(process.env.API_UPSTREAM_PORT || 3001);
const MAIN_PORT = Number(process.env.GATEWAY_MAIN_PORT ?? 80);
const HTTPS_PORT = Number(process.env.GATEWAY_HTTPS_PORT ?? 0);
const TLS_CERT_PATH = (process.env.TLS_CERT_PATH || '').trim();
const TLS_KEY_PATH = (process.env.TLS_KEY_PATH || '').trim();
const ACME_WEBROOT = (process.env.ACME_WEBROOT || '/opt/kid-director/acme-webroot').trim();
const FORCE_HTTPS_REDIRECT = process.env.FORCE_HTTPS_REDIRECT === '1';

const PORTALS = [
  {
    key: 'admin',
    title: '系统管理台',
    port: Number(process.env.PORTAL_ADMIN_PORT ?? 3100),
    defaultRoute: '/admin',
    entryPath: '/admin',
    isAllowedPath: (p) => p === '/admin' || p.startsWith('/admin/'),
  },
  {
    key: 'student',
    title: '学生沉浸创作端',
    port: Number(process.env.PORTAL_STUDENT_PORT ?? 3101),
    defaultRoute: '/s/8429',
    entryPath: '/student',
    isAllowedPath: (p) => p === '/s' || p.startsWith('/s/'),
  },
  {
    key: 'teacher',
    title: '教师中控指挥台',
    port: Number(process.env.PORTAL_TEACHER_PORT ?? 3102),
    defaultRoute: '/t/sess_demo',
    entryPath: '/teacher',
    isAllowedPath: (p) => p === '/t' || p.startsWith('/t/'),
  },
  {
    key: 'screen',
    title: '教室大屏展厅',
    port: Number(process.env.PORTAL_SCREEN_PORT ?? 3103),
    defaultRoute: '/screen/sess_demo',
    entryPath: '/screen',
    isAllowedPath: (p) => p === '/screen' || p.startsWith('/screen/'),
  },
  {
    key: 'parent',
    title: '家长成长档案',
    port: Number(process.env.PORTAL_PARENT_PORT ?? 3104),
    defaultRoute: '/p/SZ-028',
    entryPath: '/parent',
    isAllowedPath: (p) => p === '/p' || p.startsWith('/p/'),
  },
  {
    key: 'home',
    title: '居家 1对1 伴学端',
    port: Number(process.env.PORTAL_HOME_PORT ?? 3105),
    defaultRoute: '/home',
    entryPath: '/home',
    isAllowedPath: (p) => p === '/home' || p.startsWith('/home/'),
  },
];

const ENTRY_REDIRECTS = new Map([
  ['/student', { portal: 'student', target: '/s/8429' }],
  ['/student/', { portal: 'student', target: '/s/8429' }],
  ['/teacher', { portal: 'teacher', target: '/t/sess_demo' }],
  ['/teacher/', { portal: 'teacher', target: '/t/sess_demo' }],
  ['/screen', { portal: 'screen', target: '/screen/sess_demo' }],
  ['/screen/', { portal: 'screen', target: '/screen/sess_demo' }],
  ['/parent', { portal: 'parent', target: '/p/SZ-028' }],
  ['/parent/', { portal: 'parent', target: '/p/SZ-028' }],
]);

function isApiPath(pathname) {
  return (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/uploads/') ||
    pathname === '/ws' ||
    pathname === '/ws/home'
  );
}

function isSharedAssetPath(pathname) {
  return (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/demo/') ||
    pathname.startsWith('/mascots/') ||
    pathname === '/favicon.ico' ||
    pathname === '/icon.svg' ||
    pathname === '/robots.txt'
  );
}

function buildBlockedHtml(portal, requestedPath) {
  const safePath = requestedPath.replace(/[<>&"']/g, '');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>端口隔离拦截 · KidDirector</title>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; background: #F6F5F2; color: #18181B; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 460px; width: 100%; background: #FFFFFF; border: 1px solid #E5E3DC; border-radius: 24px; padding: 28px; box-shadow: 0 10px 30px rgba(0,0,0,0.04); }
    .tag { display: inline-block; padding: 4px 10px; border-radius: 999px; background: rgba(224,109,59,0.12); color: #E06D3B; font-size: 12px; font-weight: 600; }
    h1 { font-size: 20px; margin: 14px 0 8px; }
    p { font-size: 13px; color: #63625C; line-height: 1.65; margin: 0 0 14px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #F6F5F2; padding: 2px 6px; border-radius: 6px; color: #18181B; }
    a { display: inline-block; margin-top: 8px; padding: 10px 18px; border-radius: 14px; background: #E06D3B; color: #FFFFFF; text-decoration: none; font-size: 13px; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <span class="tag">403 · 独立端口模块隔离</span>
    <h1>当前端口仅开放「${portal.title}」</h1>
    <p>端口 <code>:${portal.port}</code> 已启用物理级路由隔离策略，禁止跨模块访问路径 <code>${safePath}</code>。如需进入其他模块，请使用对应模块的专属端口或入口地址。</p>
    <a href="${portal.defaultRoute}">返回${portal.title}</a>
  </div>
</body>
</html>`;
}

function tryServeAcmeChallenge(req, res, pathname) {
  const prefix = '/.well-known/acme-challenge/';
  if (!pathname.startsWith(prefix)) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return true;
  }
  const token = pathname.slice(prefix.length);
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(token)) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Invalid ACME challenge token');
    return true;
  }
  const challengeFile = path.join(ACME_WEBROOT, '.well-known', 'acme-challenge', token);
  try {
    if (!fs.existsSync(challengeFile)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return true;
    }
    const content = fs.readFileSync(challengeFile);
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': content.length,
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : content);
    return true;
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`ACME challenge read error: ${err instanceof Error ? err.message : String(err)}`);
    return true;
  }
}

function proxyHttpRequest(req, res, targetHost, targetPort, extraPortalKey, proto = 'http') {
  const headers = { ...req.headers };
  headers.host = `${targetHost}:${targetPort}`;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = proto;
  headers['x-forwarded-for'] = req.socket.remoteAddress || '';
  if (extraPortalKey) {
    headers['x-kid-portal'] = extraPortalKey;
  }

  const proxyReq = http.request(
    {
      host: targetHost,
      port: targetPort,
      method: req.method,
      path: req.url,
      headers,
    },
    (proxyRes) => {
      const outHeaders = { ...proxyRes.headers };
      if (extraPortalKey) {
        outHeaders['x-kid-portal'] = extraPortalKey;
        const cookieVal = `kd_portal=${extraPortalKey}; Path=/; SameSite=Lax${proto === 'https' ? '; Secure' : ''}`;
        if (Array.isArray(outHeaders['set-cookie'])) {
          outHeaders['set-cookie'] = [...outHeaders['set-cookie'], cookieVal];
        } else if (outHeaders['set-cookie']) {
          outHeaders['set-cookie'] = [outHeaders['set-cookie'], cookieVal];
        } else {
          outHeaders['set-cookie'] = cookieVal;
        }
      }
      res.writeHead(proxyRes.statusCode || 502, outHeaders);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ error: `上游服务不可用 (${targetHost}:${targetPort}): ${err.message}` }));
  });

  req.pipe(proxyReq);
}

function proxyWebSocketUpgrade(req, socket, head, proto = 'http') {
  const pathname = new URL(req.url || '/', 'http://localhost').pathname;
  const targetHost = isApiPath(pathname) ? API_HOST : WEB_HOST;
  const targetPort = isApiPath(pathname) ? API_PORT : WEB_PORT;

  // V2 音控主通道 TCP_NODELAY：消除 40ms PCM 音频包 Nagle 延迟
  if (typeof socket.setNoDelay === 'function') {
    socket.setNoDelay(true);
  }

  const upstream = net.connect(targetPort, targetHost, () => {
    upstream.setNoDelay(true);
    const rawLines = [`${req.method || 'GET'} ${req.url || '/'} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      const v = req.rawHeaders[i + 1];
      if (k.toLowerCase() === 'host') {
        rawLines.push(`Host: ${targetHost}:${targetPort}`);
      } else {
        rawLines.push(`${k}: ${v}`);
      }
    }
    rawLines.push(`X-Forwarded-Host: ${req.headers.host || ''}`);
    rawLines.push(`X-Forwarded-Proto: ${proto}`);
    rawLines.push(`X-Forwarded-For: ${req.socket.remoteAddress || ''}`);
    rawLines.push('', '');
    upstream.write(rawLines.join('\r\n'));
    if (head && head.length > 0) {
      upstream.write(head);
    }
    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on('error', () => {
    try {
      socket.destroy();
    } catch {
      // ignore
    }
  });
  socket.on('error', () => {
    try {
      upstream.destroy();
    } catch {
      // ignore
    }
  });
}

let httpsServerRef = null;
let tlsCertMeta = null;
let tlsLastMtimeMs = 0;

function readTlsMaterials() {
  if (!TLS_CERT_PATH || !TLS_KEY_PATH) return null;
  if (!fs.existsSync(TLS_CERT_PATH) || !fs.existsSync(TLS_KEY_PATH)) return null;
  const cert = fs.readFileSync(TLS_CERT_PATH);
  const key = fs.readFileSync(TLS_KEY_PATH);
  const stat = fs.statSync(TLS_CERT_PATH);
  let meta = null;
  try {
    const x509 = new crypto.X509Certificate(cert);
    meta = {
      subject: x509.subject,
      subjectAltName: x509.subjectAltName || null,
      issuer: x509.issuer,
      validFrom: x509.validFrom,
      validTo: x509.validTo,
    };
  } catch {
    meta = null;
  }
  return { cert, key, mtimeMs: stat.mtimeMs, meta };
}

function reloadTlsContext(reason = 'manual') {
  if (!httpsServerRef) return false;
  try {
    const mat = readTlsMaterials();
    if (!mat) return false;
    httpsServerRef.setSecureContext({ cert: mat.cert, key: mat.key });
    tlsCertMeta = mat.meta;
    tlsLastMtimeMs = mat.mtimeMs;
    console.log(
      `[portal-gateway] TLS context hot-reloaded (${reason}), validTo=${mat.meta?.validTo || 'unknown'}`
    );
    return true;
  } catch (err) {
    console.error(`[portal-gateway] TLS reload failed (${reason}):`, err instanceof Error ? err.message : err);
    return false;
  }
}

function createGatewayHealthPayload() {
  return {
    ok: true,
    service: 'kid-director-portal-gateway',
    mainPort: MAIN_PORT > 0 ? MAIN_PORT : null,
    https: {
      port: HTTPS_PORT > 0 ? HTTPS_PORT : null,
      active: Boolean(httpsServerRef),
      forceRedirect: FORCE_HTTPS_REDIRECT,
      acmeWebrootConfigured: Boolean(ACME_WEBROOT),
      cert: tlsCertMeta,
    },
    upstreams: {
      web: `${WEB_HOST}:${WEB_PORT}`,
      api: `${API_HOST}:${API_PORT}`,
    },
    portals: PORTALS.map((p) => ({
      key: p.key,
      title: p.title,
      dedicatedPort: p.port,
      entryPath: p.entryPath,
      defaultRoute: p.defaultRoute,
    })),
    timestamp: new Date().toISOString(),
  };
}

function createDedicatedPortalServer(portal) {
  const server = http.createServer((req, res) => {
    const parsed = new URL(req.url || '/', 'http://localhost');
    const pathname = parsed.pathname;

    if (pathname === '/__gateway/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ...createGatewayHealthPayload(), activePortal: portal.key }));
      return;
    }

    // 后端 API 与上传媒体透传
    if (isApiPath(pathname)) {
      proxyHttpRequest(req, res, API_HOST, API_PORT, portal.key);
      return;
    }

    // 共享前端静态资源透传
    if (isSharedAssetPath(pathname)) {
      proxyHttpRequest(req, res, WEB_HOST, WEB_PORT, portal.key);
      return;
    }

    // 独立端口根路径重定向到本模块默认页
    if (pathname === '/' || pathname === portal.entryPath || pathname === `${portal.entryPath}/`) {
      if (portal.isAllowedPath(pathname)) {
        proxyHttpRequest(req, res, WEB_HOST, WEB_PORT, portal.key);
        return;
      }
      res.writeHead(302, {
        Location: `${portal.defaultRoute}${parsed.search}`,
        'Set-Cookie': `kd_portal=${portal.key}; Path=/; SameSite=Lax`,
        'X-Kid-Portal': portal.key,
      });
      res.end();
      return;
    }

    // 严格模块隔离：禁止跨模块路径访问
    if (!portal.isAllowedPath(pathname)) {
      res.writeHead(403, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Kid-Portal': portal.key,
        'Cache-Control': 'no-store',
      });
      res.end(buildBlockedHtml(portal, pathname));
      return;
    }

    proxyHttpRequest(req, res, WEB_HOST, WEB_PORT, portal.key);
  });

  server.on('upgrade', proxyWebSocketUpgrade);
  return server;
}

function handleMainGatewayRequest(req, res, proto) {
  const parsed = new URL(req.url || '/', 'http://localhost');
  const pathname = parsed.pathname;

  // ACME HTTP-01 自动签发与续期校验（必须始终允许明文 HTTP 直达）
  if (tryServeAcmeChallenge(req, res, pathname)) {
    return;
  }

  if (pathname === '/__gateway/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ...createGatewayHealthPayload(),
        activePortal: proto === 'https' ? 'main-gateway-https' : 'main-gateway',
      })
    );
    return;
  }

  // 可选 HTTP -> HTTPS 跳转（仅对 GET/HEAD 生效，跳过 ACME 与健康检查）
  if (
    proto === 'http' &&
    FORCE_HTTPS_REDIRECT &&
    httpsServerRef &&
    (req.method === 'GET' || req.method === 'HEAD')
  ) {
    const rawHost = (req.headers.host || '').split(':')[0];
    if (rawHost) {
      const portSuffix = HTTPS_PORT === 443 ? '' : `:${HTTPS_PORT}`;
      res.writeHead(308, {
        Location: `https://${rawHost}${portSuffix}${req.url || '/'}`,
      });
      res.end();
      return;
    }
  }

  if (isApiPath(pathname)) {
    proxyHttpRequest(req, res, API_HOST, API_PORT, null, proto);
    return;
  }

  // 快捷独立模块入口路径（写入对应 kd_portal cookie 并跳转）
  const entry = ENTRY_REDIRECTS.get(pathname);
  if (entry) {
    res.writeHead(302, {
      Location: `${entry.target}${parsed.search}`,
      'Set-Cookie': `kd_portal=${entry.portal}; Path=/; SameSite=Lax${proto === 'https' ? '; Secure' : ''}`,
      'X-Kid-Portal': entry.portal,
    });
    res.end();
    return;
  }

  let inferredPortal = null;
  if (pathname === '/admin' || pathname.startsWith('/admin/')) inferredPortal = 'admin';
  else if (pathname.startsWith('/s/')) inferredPortal = 'student';
  else if (pathname.startsWith('/t/')) inferredPortal = 'teacher';
  else if (pathname.startsWith('/screen/')) inferredPortal = 'screen';
  else if (pathname.startsWith('/p/')) inferredPortal = 'parent';
  else if (pathname === '/home' || pathname.startsWith('/home/')) inferredPortal = 'home';

  proxyHttpRequest(req, res, WEB_HOST, WEB_PORT, inferredPortal, proto);
}

function createMainPortServer() {
  const server = http.createServer((req, res) => handleMainGatewayRequest(req, res, 'http'));
  server.on('upgrade', (req, socket, head) => proxyWebSocketUpgrade(req, socket, head, 'http'));
  return server;
}

function createMainHttpsServer(mat) {
  const server = https.createServer({ cert: mat.cert, key: mat.key }, (req, res) =>
    handleMainGatewayRequest(req, res, 'https')
  );
  server.on('upgrade', (req, socket, head) => proxyWebSocketUpgrade(req, socket, head, 'https'));
  return server;
}

const servers = [];

for (const portal of PORTALS) {
  if (!portal.port || portal.port <= 0) continue;
  const s = createDedicatedPortalServer(portal);
  s.listen(portal.port, BIND_HOST, () => {
    console.log(
      `[portal-gateway] :${portal.port} -> [${portal.key}] ${portal.title} (default=${portal.defaultRoute}, strict-isolation=ON)`
    );
  });
  servers.push(s);
}

if (MAIN_PORT > 0) {
  const mainSrv = createMainPortServer();
  mainSrv.listen(MAIN_PORT, BIND_HOST, () => {
    console.log(
      `[portal-gateway] :${MAIN_PORT} -> Main Multi-Entry Gateway (/admin /student /teacher /screen /parent /home + /api + /ws + /.well-known/acme-challenge)`
    );
  });
  servers.push(mainSrv);
}

if (HTTPS_PORT > 0) {
  const mat = readTlsMaterials();
  if (mat) {
    const httpsSrv = createMainHttpsServer(mat);
    httpsServerRef = httpsSrv;
    tlsCertMeta = mat.meta;
    tlsLastMtimeMs = mat.mtimeMs;
    httpsSrv.listen(HTTPS_PORT, BIND_HOST, () => {
      console.log(
        `[portal-gateway] :${HTTPS_PORT} (HTTPS+WSS) -> TLS Active (validTo=${mat.meta?.validTo || 'unknown'}, SAN=${mat.meta?.subjectAltName || 'n/a'})`
      );
    });
    servers.push(httpsSrv);
  } else {
    console.warn(
      `[portal-gateway] GATEWAY_HTTPS_PORT=${HTTPS_PORT} configured, but TLS cert/key not found yet (${TLS_CERT_PATH || 'unset'}). Running HTTP-only until cert is issued.`
    );
  }
}

// 定期检测证书 mtime 自动热更新（兜底 Let's Encrypt 6 天短周期 IP 证书续期）
const tlsWatchTimer =
  HTTPS_PORT > 0 && TLS_CERT_PATH && TLS_KEY_PATH
    ? setInterval(() => {
        if (!httpsServerRef) return;
        try {
          const stat = fs.statSync(TLS_CERT_PATH);
          if (stat.mtimeMs > tlsLastMtimeMs) {
            reloadTlsContext('mtime-watch');
          }
        } catch {
          // ignore transient write race
        }
      }, 5 * 60 * 1000)
    : null;
if (tlsWatchTimer && typeof tlsWatchTimer.unref === 'function') {
  tlsWatchTimer.unref();
}

process.on('SIGHUP', () => {
  reloadTlsContext('SIGHUP');
});

function shutdown() {
  if (tlsWatchTimer) clearInterval(tlsWatchTimer);
  for (const s of servers) {
    try {
      s.close();
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
