'use client';

import { useCallback, useRef, useState } from 'react';

export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setMessage(msg);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setMessage(null), 2600);
  }, []);

  return { message, showToast };
}

export function ToastBanner({ message }: { message: string | null }) {
  return (
    <div
      className={`no-print fixed top-[64px] left-1/2 -translate-x-1/2 sm:top-auto sm:bottom-5 sm:left-5 sm:translate-x-0 z-[55] pointer-events-none transition-all duration-200 ${
        message ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
      }`}
    >
      {message && (
        <div className="px-4 py-2 rounded-full bg-white/95 backdrop-blur-md border-2 border-amber-200 text-slate-800 text-xs font-extrabold shadow-[0_12px_28px_rgba(30,58,108,0.16)] tracking-wide whitespace-nowrap max-w-[92vw] truncate inline-flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" />
          <span className="truncate">{message}</span>
        </div>
      )}
    </div>
  );
}
