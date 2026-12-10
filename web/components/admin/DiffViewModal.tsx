"use client";

import React, { useState } from "react";
import {
  X,
  History,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  FileCode,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Calendar,
  User,
} from "lucide-react";
import { RevisionDiffResponse, reverseRevision } from "@/lib/api";

interface DiffViewModalProps {
  diffData: RevisionDiffResponse | null;
  isLoading: boolean;
  onClose: () => void;
  onRevisionReversed: (revId: string) => void;
}

export function DiffViewModal({
  diffData,
  isLoading,
  onClose,
  onRevisionReversed,
}: DiffViewModalProps) {
  const [isReversing, setIsReversing] = useState(false);
  const [viewMode, setViewMode] = useState<"diff" | "json">("diff");
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!diffData && !isLoading) return null;

  const handleExecuteReverse = async () => {
    if (!diffData) return;
    setIsReversing(true);
    setFeedback(null);
    try {
      const res = await reverseRevision(diffData.revision_id);
      if (res.success) {
        setFeedback("Successfully reversed this revision to its prior baseline!");
        onRevisionReversed(diffData.revision_id);
      } else {
        setFeedback(res.message || "Rollback failed.");
      }
    } catch (err: any) {
      setFeedback(err?.message || "Failed to execute reverse rollback.");
    } finally {
      setIsReversing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#0c0a22] border border-white/15 rounded-3xl shadow-[0_0_50px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden text-white font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-6 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-purple-950/20 via-[#120f36] to-indigo-950/20">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-[#D4FF58]/10 border border-[#D4FF58]/30 flex items-center justify-center text-[#D4FF58] shadow-inner">
              <History className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-base text-white tracking-tight">
                  {diffData ? `diff view — ${diffData.revision_id}` : "Loading Diff..."}
                </h3>
                {diffData?.is_reversed && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    REVERSED
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {diffData?.title || "Inspecting snapshot state changes"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Switcher */}
            <div className="flex items-center gap-1 p-0.5 rounded-xl bg-white/5 border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setViewMode("diff")}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  viewMode === "diff"
                    ? "bg-[#D4FF58] text-black font-bold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Unified Diff
              </button>
              <button
                type="button"
                onClick={() => setViewMode("json")}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  viewMode === "json"
                    ? "bg-[#D4FF58] text-black font-bold"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Side-by-Side JSON
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoading ? (
            <div className="py-24 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-[#D4FF58]" />
              <span>Computing unified diff from snapshot...</span>
            </div>
          ) : !diffData ? (
            <div className="py-16 text-center text-slate-500 text-xs">
              Unable to load revision diff details.
            </div>
          ) : (
            <>
              {/* Revision Meta Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="text-[10px] uppercase font-mono text-slate-500">TARGET SCOPE</div>
                  <div className="text-xs font-bold text-white mt-0.5">{diffData.target_type}</div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="text-[10px] uppercase font-mono text-slate-500">AUTHOR</div>
                  <div className="text-xs font-bold text-white mt-0.5 truncate">{diffData.author}</div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="text-[10px] uppercase font-mono text-slate-500">REVISION DATE</div>
                  <div className="text-xs font-bold text-[#D4FF58] mt-0.5">
                    {new Date(diffData.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>

              {diffData.description && (
                <div className="p-3.5 rounded-xl bg-indigo-950/20 border border-indigo-500/20 text-xs text-slate-300">
                  <span className="font-bold text-indigo-300">Change Summary: </span>
                  {diffData.description}
                </div>
              )}

              {/* Diff Code View */}
              {viewMode === "diff" ? (
                <div className="rounded-2xl bg-[#070614] border border-white/15 overflow-hidden font-mono text-xs shadow-inner">
                  <div className="px-4 py-2 border-b border-white/10 bg-white/[0.02] flex items-center justify-between text-slate-500 text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="text-rose-400 font-bold">--- Before (Previous)</span>
                      <span className="text-slate-600">•</span>
                      <span className="text-emerald-400 font-bold">+++ After (Applied)</span>
                    </div>
                    <span>{diffData.diff_lines.length} lines</span>
                  </div>

                  <div className="p-4 overflow-x-auto max-h-[380px] divide-y divide-white/[0.02] space-y-0.5">
                    {diffData.diff_lines.map((line, idx) => {
                      if (line.type === "added") {
                        return (
                          <div
                            key={idx}
                            className="bg-emerald-950/40 text-emerald-300 px-3 py-1 rounded flex items-center gap-2"
                          >
                            <span className="text-emerald-500 font-bold select-none">+</span>
                            <span className="whitespace-pre">{line.text.slice(1)}</span>
                          </div>
                        );
                      }
                      if (line.type === "removed") {
                        return (
                          <div
                            key={idx}
                            className="bg-rose-950/40 text-rose-300 px-3 py-1 rounded flex items-center gap-2"
                          >
                            <span className="text-rose-500 font-bold select-none">-</span>
                            <span className="whitespace-pre">{line.text.slice(1)}</span>
                          </div>
                        );
                      }
                      if (line.type === "range" || line.type === "header") {
                        return (
                          <div
                            key={idx}
                            className="bg-indigo-950/30 text-indigo-300 px-3 py-0.5 text-[11px] font-semibold"
                          >
                            {line.text}
                          </div>
                        );
                      }
                      return (
                        <div key={idx} className="text-slate-400 px-3 py-0.5 whitespace-pre">
                          {line.text}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Side-by-Side JSON comparison */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-2xl bg-[#070614] border border-rose-500/20 p-4 font-mono text-xs overflow-auto max-h-[380px]">
                    <div className="text-[11px] uppercase font-bold text-rose-400 mb-2 pb-1 border-b border-rose-500/20">
                      Before State (Rollback Baseline)
                    </div>
                    <pre className="text-slate-300 whitespace-pre">
                      {JSON.stringify(diffData.before_state, null, 2)}
                    </pre>
                  </div>

                  <div className="rounded-2xl bg-[#070614] border border-emerald-500/20 p-4 font-mono text-xs overflow-auto max-h-[380px]">
                    <div className="text-[11px] uppercase font-bold text-emerald-400 mb-2 pb-1 border-b border-emerald-500/20">
                      After State (Applied Configuration)
                    </div>
                    <pre className="text-slate-300 whitespace-pre">
                      {JSON.stringify(diffData.after_state, null, 2)}
                    </pre>
                  </div>
                </div>
              )}

              {feedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
                    feedback.includes("Successfully")
                      ? "bg-emerald-500/10 text-emerald-300 border border-emerald-500/30"
                      : "bg-rose-500/10 text-rose-300 border border-rose-500/30"
                  }`}
                >
                  {feedback.includes("Successfully") ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <span>{feedback}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Modal Footer with "reverse" Action */}
        <div className="p-4 border-t border-white/10 bg-[#080718] flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 text-xs font-semibold transition-colors"
          >
            Close
          </button>

          {diffData && (
            <div className="flex items-center gap-3">
              {diffData.is_reversed ? (
                <div className="flex items-center gap-2 text-xs text-amber-300 font-mono">
                  <CheckCircle2 className="h-4 w-4 text-amber-400" />
                  <span>Revision has already been reversed ({diffData.reversed_by || "admin"})</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleExecuteReverse}
                  disabled={isReversing}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-indigo-700 hover:from-purple-500 hover:to-indigo-600 text-white font-bold text-xs shadow-lg shadow-indigo-950/60 transition-all hover:scale-105"
                >
                  {isReversing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5 stroke-[2.5]" />
                  )}
                  <span>{isReversing ? "Reversing..." : `Confirm Reverse to Prior Baseline`}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
