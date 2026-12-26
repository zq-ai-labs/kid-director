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
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none transition-all duration-200 ${
        message ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
      }`}
    >
      {message && (
        <div className="px-4 py-2 rounded-full bg-[#18181B] text-white text-xs font-medium shadow-xl tracking-wide whitespace-nowrap max-w-[92vw] truncate">
          {message}
        </div>
      )}
    </div>
  );
}
