export type ModulePortalKey = 'admin' | 'student' | 'teacher' | 'screen' | 'parent' | 'home';

export interface PortalDefinition {
  key: ModulePortalKey;
  port: number;
  entryPath: string;
  defaultRoute: string;
  routePrefix: string;
  productTag: string;
  title: string;
  shortTitle: string;
  desc: string;
}

export const PORTAL_DEFINITIONS: readonly PortalDefinition[] = [
  {
    key: 'admin',
    port: 3100,
    entryPath: '/admin',
    defaultRoute: '/admin',
    routePrefix: '/admin',
    productTag: 'System Admin',
    title: '系统管理台',
    shortTitle: '管理台',
    desc: '独立建课中心、大模型通道状态监控与多端口独立入口分发矩阵',
  },
  {
    key: 'student',
    port: 3101,
    entryPath: '/student',
    defaultRoute: '/s/8429',
    routePrefix: '/s',
    productTag: 'Product A · Class',
    title: '学生沉浸创作端',
    shortTitle: '学生创作端',
    desc: 'iPadOS 极简画室 · 纸面草图 → 语音核对 → 滑动幕布双版修改 → 三问复盘',
  },
  {
    key: 'teacher',
    port: 3102,
    entryPath: '/teacher',
    defaultRoute: '/t/sess_demo',
    routePrefix: '/t',
    productTag: 'Product A · Class',
    title: '教师中控指挥台',
    shortTitle: '教师中控台',
    desc: '一键冻结全场平板 · 严审拦截重绘 · 助教远程代打字 · 脱敏复盘导出',
  },
  {
    key: 'screen',
    port: 3103,
    entryPath: '/screen',
    defaultRoute: '/screen/sess_demo',
    routePrefix: '/screen',
    productTag: 'Product A · Class',
    title: '教室大屏展厅',
    shortTitle: '大屏展厅',
    desc: '暗夜美术馆三联进化展 · 破冰翻车找茬 · AI 现场识草图彩蛋',
  },
  {
    key: 'parent',
    port: 3104,
    entryPath: '/parent',
    defaultRoute: '/p/SZ-028',
    routePrefix: '/p',
    productTag: 'Unified Archive',
    title: '家长作品成长档案',
    shortTitle: '家长作品集',
    desc: '零注册零正脸隐私 · 滑动对比铁证 · 教室与居家统一作品时间线',
  },
  {
    key: 'home',
    port: 3105,
    entryPath: '/home',
    defaultRoute: '/home',
    routePrefix: '/home',
    productTag: 'Product B · Home',
    title: '居家 1对1 伴学端',
    shortTitle: '居家伴学端',
    desc: '白名单安全裁剪 · 费曼禁报答案白板 · 家长 PIN 护眼熔断',
  },
] as const;

const PORTAL_BY_KEY = new Map<ModulePortalKey, PortalDefinition>(
  PORTAL_DEFINITIONS.map((item) => [item.key, item])
);

const DEDICATED_PORTS = new Set<number>(PORTAL_DEFINITIONS.map((item) => item.port));

export function getPortalDef(key: ModulePortalKey): PortalDefinition {
  return PORTAL_BY_KEY.get(key)!;
}

export function isDedicatedPortMode(): boolean {
  if (typeof window === 'undefined') return false;
  const port = Number(window.location.port);
  return Number.isFinite(port) && DEDICATED_PORTS.has(port);
}

/**
 * 构建目标模块的隔离访问地址：
 * - 若当前处于 3100-3105 独立端口模式，自动切换到目标模块的专属端口（避免跨端口 403）
 * - 若当前处于 80/443 或本地 3000 模式，则使用当前域名的隔离路径
 */
export function buildPortalUrl(key: ModulePortalKey, customRoute?: string): string {
  const def = getPortalDef(key);
  const targetRoute = customRoute || def.defaultRoute;
  if (typeof window === 'undefined') return targetRoute;

  if (isDedicatedPortMode()) {
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${window.location.hostname}:${def.port}${targetRoute}`;
  }
  return targetRoute;
}

/** 构建独立端口直达地址（用于管理台展示） */
export function buildDedicatedPortUrl(key: ModulePortalKey, customRoute?: string): string {
  const def = getPortalDef(key);
  const route = customRoute && customRoute !== def.defaultRoute ? customRoute : '';
  if (typeof window === 'undefined') {
    return `http://localhost:${def.port}${route}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
  return `${protocol}//${window.location.hostname}:${def.port}${route}`;
}

/** 构建 80/当前主域名隔离入口地址（用于管理台展示） */
export function buildGatewayEntryUrl(key: ModulePortalKey, customRoute?: string): string {
  const def = getPortalDef(key);
  const route = customRoute || def.entryPath;
  if (typeof window === 'undefined') return route;
  const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
  const currentPort = Number(window.location.port);
  if (Number.isFinite(currentPort) && DEDICATED_PORTS.has(currentPort)) {
    return `${protocol}//${window.location.hostname}${route}`;
  }
  return `${window.location.origin}${route}`;
}
