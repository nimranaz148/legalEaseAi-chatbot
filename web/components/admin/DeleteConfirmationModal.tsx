"use client";

import React from "react";
import {
  Trash2,
  AlertTriangle,
  X,
  Loader2,
  Database,
  Layers,
  FileText,
} from "lucide-react";
import { KnowledgeBase } from "@/types/api";

interface DeleteConfirmationModalProps {
  kb: KnowledgeBase | null;
  isOpen: boolean;
  isDeleting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmationModal({
  kb,
  isOpen,
  isDeleting,
  onClose,
  onConfirm,
}: DeleteConfirmationModalProps) {
  if (!isOpen || !kb) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-[#0e0c24] border border-red-500/30 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-[0_0_50px_rgba(239,68,68,0.15)] relative text-white space-y-6">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          disabled={isDeleting}
          className="absolute right-5 top-5 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-2xl bg-red-950/60 border border-red-500/40 text-red-400 flex items-center justify-center shrink-0 shadow-lg shadow-red-950/50">
            <Trash2 className="h-6 w-6 stroke-[2.2]" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/30 text-red-400 text-[10px] font-mono font-bold uppercase tracking-wider mb-1">
              <AlertTriangle className="h-3 w-3" />
              <span>Permanent Deletion</span>
            </div>
            <h2 className="text-lg font-black text-white tracking-tight leading-tight">
              Delete Knowledge Base?
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              This action cannot be undone and will drop vector indexes.
            </p>
          </div>
        </div>

        {/* Collection Details Card */}
        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <span className="text-xs text-slate-400">Collection Name:</span>
            <span className="text-xs font-bold text-white font-mono">{kb.display_name}</span>
          </div>

          <div className="flex items-center justify-between pb-2 border-b border-white/10 text-xs">
            <span className="text-slate-400">Qdrant Collection:</span>
            <span className="text-indigo-300 font-mono text-[11px] truncate max-w-[180px]">
              {kb.collection_name}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-center font-mono">
            <div className="p-2 rounded-xl bg-black/30 border border-white/5">
              <div className="text-[10px] text-slate-400 uppercase">Documents</div>
              <div className="text-xs font-extrabold text-white mt-0.5">{kb.doc_count}</div>
            </div>
            <div className="p-2 rounded-xl bg-black/30 border border-white/5">
              <div className="text-[10px] text-slate-400 uppercase">Vector Chunks</div>
              <div className="text-xs font-extrabold text-[#D4FF58] mt-0.5">{kb.chunk_count}</div>
            </div>
          </div>
        </div>

        {/* Warning Alert */}
        <div className="p-3.5 rounded-2xl bg-red-950/40 border border-red-800/60 text-red-200 text-xs leading-relaxed flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          <div>
            All associated documents and <strong className="text-white">768-dim embeddings</strong> will be permanently purged from Docker Qdrant (port 6333) and the database.
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white font-semibold text-xs transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirm}
            className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-red-950/60 transition-all hover:scale-[1.02] disabled:opacity-50"
          >
            {isDeleting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-white" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4" />
                <span>Delete Permanently</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
