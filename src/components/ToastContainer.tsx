"use client";

import React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Info,
  X,
} from "lucide-react";

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  actionLabel?: string;
  actionHref?: string;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2.5 sm:w-full sm:max-w-md pointer-events-none"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === "success";
        const isError = toast.type === "error";

        const containerStyle = isSuccess
          ? "bg-slate-900/95 border-emerald-500/40 text-emerald-100 shadow-emerald-950/50"
          : isError
            ? "bg-slate-900/95 border-rose-500/40 text-rose-100 shadow-rose-950/50"
            : "bg-slate-900/95 border-indigo-500/40 text-indigo-100 shadow-indigo-950/50";

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto toast-slide-in rounded-2xl border backdrop-blur-md shadow-2xl p-4 flex items-start gap-3 ${containerStyle}`}
          >
            {isSuccess ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : isError ? (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
            )}

            <div className="flex-1 min-w-0 space-y-2">
              <p className="text-xs sm:text-sm leading-relaxed break-words">
                {toast.message}
              </p>
              {toast.actionHref && toast.actionLabel && (
                <a
                  href={toast.actionHref}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-medium transition"
                >
                  {toast.actionLabel}
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="通知を閉じる"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
