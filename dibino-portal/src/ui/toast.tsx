'use client';

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';

type Tone = 'ok' | 'error';
type ToastFn = (message: string, tone?: Tone) => void;

const ToastContext = createContext<ToastFn>(() => undefined);
export const useToast = (): ToastFn => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ message: string; tone: Tone } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback<ToastFn>((message, tone = 'ok') => {
    setState({ message, tone });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState(null), tone === 'error' ? 6000 : 3000);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={`glass pointer-events-none fixed inset-x-4 bottom-28 z-[60] mx-auto flex max-w-md items-center gap-2 rounded-2xl px-4 py-3 text-sm transition-all duration-200 lg:bottom-6 ${
          state ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0'
        }`}
      >
        {state?.tone === 'error' ? (
          <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden />
        ) : (
          <CircleCheck className="size-5 shrink-0 text-ok" aria-hidden />
        )}
        <span>{state?.message}</span>
      </div>
    </ToastContext.Provider>
  );
}
