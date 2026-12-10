"use client";

import React, { useEffect } from "react";
import { CheckCircle2, AlertCircle, X, Sparkles, Trash2 } from "lucide-react";

export interface ToastData {
  id?: string;
  type?: "success" | "error" | "info" | "delete";
  title: string;
  message: string;
}

interface ToastNotificationProps {
  toast: ToastData | null;
  onClose: () => void;
  durationMs?: number;
}

export function ToastNotification({
  toast,
  onClose,
  durationMs = 4500,
}: ToastNotificationProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      onClose();
    }, durationMs);

    return () => clearTimeout(timer);
  }, [toast, onClose, durationMs]);

  if (!toast) return null;

  const isDelete = toast.type === "delete";
  const isError = toast.type === "error";

  return (
    <div className="fixed bottom-6 right-6 z-50 max-w-sm w-full animate-in slide-in-from-bottom-5 fade-in duration-300">
      <div
        className={`p-4 rounded-2xl backdrop-blur-xl shadow-2xl border flex items-start gap-3.5 transition-all ${
          isDelete
            ? "bg-[#140b12]/95 border-red-500/40 shadow-red-950/40 text-red-200"
            : isError
            ? "bg-[#180d0d]/95 border-rose-500/40 shadow-rose-950/40 text-rose-200"
            : "bg-[#0b1414]/95 border-emerald-500/40 shadow-emerald-950/40 text-emerald-100"
        }`}
      >
        {/* Icon */}
        <div
          className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border ${
            isDelete
              ? "bg-red-950/80 border-red-500/50 text-red-400"
              : isError
              ? "bg-rose-950/80 border-rose-500/50 text-rose-400"
              : "bg-emerald-950/80 border-emerald-500/50 text-[#D4FF58]"
          }`}
        >
          {isDelete ? (
            <Trash2 className="h-4 w-4" />
          ) : isError ? (
            <AlertCircle className="h-4 w-4" />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
        </div>

        {/* Text */}
        <div className="flex-1 pr-1">
          <h4 className="text-xs font-bold text-white leading-tight">
            {toast.title}
          </h4>
          <p className="text-[11px] text-slate-300 mt-1 leading-snug">
            {toast.message}
          </p>
        </div>

        {/* Dismiss Button */}
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
