#!/usr/bin/env node
/**
 * 深圳线下教室局域网一键启动助手（pnpm classroom）
 * - 自动识别本机 Wi-Fi 局域网 IPv4，打印主讲端、大屏端、iPad 扫码学生端与家长档案入口
 * - 默认优先以生产构建模式（start）零抖动启动；传 --dev 可切热重载开发模式
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const isDev = process.argv.includes('--dev');
const serverPort = process.env.PORT || '3001';
const webPort = process.env.WEB_PORT || '3000';

function detectLanIp() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) ips.push(info.address);
    }
  }
  return (
    ips.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.') || ip.startsWith('172.')) ??
    ips[0] ??
    'localhost'
  );
}

const hasBuild =
  fs.existsSync(path.join(rootDir, 'apps/server/dist/index.js')) &&
  fs.existsSync(path.join(rootDir, 'apps/web/.next/BUILD_ID'));

const mode = isDev || !hasBuild ? 'dev' : 'start';
const lanIp = detectLanIp();

console.log('\n=====================================================================');
console.log('  KidDirector · 线下少儿 AI 创造力教室一键启动台');
console.log('=====================================================================');
console.log(`  运行模式      : ${mode === 'start' ? '生产稳定模式 (start)' : '热重载开发模式 (dev)'}`);
console.log(`  主讲总控入口  : http://localhost:${webPort}`);
console.log(`  教师中控台    : http://localhost:${webPort}/t/sess_demo`);
console.log(`  暗夜大屏展厅  : http://localhost:${webPort}/screen/sess_demo`);
console.log(`  iPad 学生入座 : http://${lanIp}:${webPort}/s/8429  (同 Wi-Fi 扫码直达)`);
console.log(`  家长微信画册  : http://${lanIp}:${webPort}/p/SZ-028`);
console.log(`  居家 1对1 端  : http://localhost:${webPort}/home  (演示家长 PIN: 1234)`);
console.log(`  核心 API/WS   : http://${lanIp}:${serverPort}/api/health`);
console.log('=====================================================================\n');

const env = {
  ...process.env,
  PORT: serverPort,
  WEB_ORIGIN: process.env.WEB_ORIGIN || '*',
};

const serverArgs =
  mode === 'start'
    ? ['--filter', '@kid-director/server', 'start']
    : ['--filter', '@kid-director/server', 'dev'];

const webArgs =
  mode === 'start'
    ? ['--filter', '@kid-director/web', 'exec', 'next', 'start', '-H', '0.0.0.0', '-p', webPort]
    : ['--filter', '@kid-director/web', 'exec', 'next', 'dev', '-H', '0.0.0.0', '-p', webPort];

const serverProc = spawn('pnpm', serverArgs, { cwd: rootDir, env, stdio: 'inherit' });
const webProc = spawn('pnpm', webArgs, { cwd: rootDir, env, stdio: 'inherit' });

function shutdown(signal) {
  serverProc.kill(signal);
  webProc.kill(signal);
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
