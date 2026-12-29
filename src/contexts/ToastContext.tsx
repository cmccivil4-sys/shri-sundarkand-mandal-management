import React, { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';

type ToastVariant = 'success' | 'error' | 'info';
interface ToastAction { label: string; onClick: () => void; }
interface ToastItem { id: number; message: string; variant: ToastVariant; action?: ToastAction; }
interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant, options?: { duration?: number; action?: ToastAction }) => void;
}
const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);
  const timers = useRef<Map<number, number>>(new Map());

  const dismissToast = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback<ToastContextValue['showToast']>((message, variant = 'info', options) => {
    const id = ++nextId.current;
    const duration = Math.max(1500, options?.duration ?? 3600);
    setToasts((current) => [...current.slice(-3), { id, message, variant, action: options?.action }]);
    timers.current.set(id, window.setTimeout(() => dismissToast(id), duration));
  }, [dismissToast]);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-4 z-[100] mx-auto flex max-w-md flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5" aria-label="सूचना">
        {toasts.map((toast) => {
          const Icon = toast.variant === 'success' ? CheckCircle2 : toast.variant === 'error' ? XCircle : Info;
          const tone = toast.variant === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
            : toast.variant === 'error'
              ? 'border-red-200 bg-red-50 text-red-950'
              : 'border-[#E2D5BE] bg-white text-[#3D2518]';
          return (
            <div key={toast.id} role={toast.variant === 'error' ? 'alert' : 'status'} aria-live={toast.variant === 'error' ? 'assertive' : 'polite'} className={`mandal-toast-enter pointer-events-auto flex items-center gap-2 rounded-xl border px-3.5 py-3 text-sm shadow-lg ${tone}`}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">{toast.message}</span>
              {toast.action && <button type="button" onClick={() => { toast.action?.onClick(); dismissToast(toast.id); }} className="shrink-0 rounded-md px-2 py-1 text-xs font-bold underline underline-offset-2">{toast.action.label}</button>}
              <button type="button" onClick={() => dismissToast(toast.id)} aria-label="सूचना बंद करा" className="shrink-0 rounded-md p-1 opacity-70 hover:opacity-100"><X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextValue => {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used within ToastProvider.');
  return context;
};
