import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'KidDirector · 少儿 AI 创造力互动教室',
  description: '人机协同、人类主导的少儿 AI 创造力课堂（Class）与居家 1 对 1 伴学系统（Home）。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
