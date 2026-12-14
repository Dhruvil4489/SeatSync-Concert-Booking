import { CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';

export function ToastBanner({ toast, onDismiss }) {
  if (!toast) return null;

  const styles = {
    success: 'border-emerald-500/40 bg-midnight-900/95 text-emerald-100',
    error: 'border-rose-500/40 bg-midnight-900/95 text-rose-100',
    info: 'border-purple-500/40 bg-midnight-900/95 text-slate-100',
  };

  const icons = {
    success: <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />,
    error: <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />,
    info: <Info className="h-4 w-4 text-purple-400 shrink-0" />,
  };

  return (
    <div className="no-print fixed bottom-5 right-5 z-50 max-w-sm">
      <div
        role="status"
        aria-live="polite"
        className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-md ${
          styles[toast.type] || styles.info
        }`}
      >
        {icons[toast.type] || icons.info}
        <span className="flex-1 text-xs sm:text-sm font-medium">{toast.message}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
