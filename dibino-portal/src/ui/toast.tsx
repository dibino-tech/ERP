'use client';

import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, RotateCcw, X } from 'lucide-react';

type Tone = 'ok' | 'error';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  action?: ToastAction;
  duration?: number;
}

type ToastFn = (message: string, tone?: Tone, options?: ToastOptions) => void;

const ToastContext = createContext<ToastFn>(() => undefined);
export const useToast = (): ToastFn => useContext(ToastContext);

interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  action?: ToastAction;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ToastItem | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const seq = useRef(0);

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current);
    setState(null);
  }, []);

  const show = useCallback<ToastFn>((message, tone = 'ok', options) => {
    const id = ++seq.current;
    setState({ id, message, tone, action: options?.action });
    window.clearTimeout(timer.current);
    const ms = options?.duration ?? (options?.action ? 5500 : tone === 'error' ? 6000 : 3200);
    timer.current = window.setTimeout(() => setState(null), ms);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        data-testid="smart-toast"
        className={`glass fixed inset-x-4 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-[85] mx-auto flex max-w-md items-center gap-2.5 rounded-2xl px-4 py-3 text-sm transition-all duration-200 lg:bottom-6 ${
          state ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
        }`}
      >
        {state?.tone === 'error' ? (
          <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden />
        ) : (
          <CircleCheck className="size-5 shrink-0 text-ok" aria-hidden />
        )}
        <span className="min-w-0 flex-1 font-medium">{state?.message}</span>
        {state?.action ? (
          <button
            type="button"
            onClick={() => {
              const fn = state.action?.onClick;
              dismiss();
              fn?.();
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-accent px-2.5 py-1 text-xs font-bold text-on-accent transition-colors hover:bg-accent-strong"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {state.action.label}
          </button>
        ) : null}
        {state ? (
          <button
            type="button"
            aria-label="بستن اعلان"
            onClick={dismiss}
            className="grid size-7 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
