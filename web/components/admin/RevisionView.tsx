"use client";

import React, { useState, useEffect } from "react";
import {
  History,
  RotateCcw,
  CheckCircle2,
  Calendar,
  User,
  ShieldCheck,
  RefreshCw,
  GitCommit,
  ExternalLink,
  SlidersHorizontal,
  ArrowRight,
  Split,
  Eye,
} from "lucide-react";
import {
  getRevisions,
  getRevisionDiff,
  RevisionItem,
  RevisionDiffResponse,
} from "@/lib/api";
import { DiffViewModal } from "./DiffViewModal";

interface RevisionViewProps {
  onShowToast: (data: { type: "success" | "error" | "info"; title: string; message: string }) => void;
}

export function RevisionView({ onShowToast }: RevisionViewProps) {
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDiff, setSelectedDiff] = useState<RevisionDiffResponse | null>(null);
  const [isLoadingDiff, setIsLoadingDiff] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    loadRevisions();
  }, []);

  const loadRevisions = async () => {
    setIsLoading(true);
    try {
      const data = await getRevisions();
      setRevisions(data);
    } catch (err: any) {
      onShowToast({
        type: "error",
        title: "Load Failed",
        message: err?.message || "Failed to load system revisions.",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenDiff = async (revId: string) => {
    setIsModalOpen(true);
    setIsLoadingDiff(true);
    try {
      const diffData = await getRevisionDiff(revId);
      setSelectedDiff(diffData);
    } catch (err: any) {
      onShowToast({
        type: "error",
        title: "Diff Failed",
        message: err?.message || "Failed to load revision diff.",
      });
      setIsModalOpen(false);
    } finally {
      setIsLoadingDiff(false);
    }
  };

  const handleRevisionReversed = (revId: string) => {
    loadRevisions();
    onShowToast({
      type: "success",
      title: "Rollback Complete",
      message: `Revision ${revId} state reversed successfully.`,
    });
  };

  // Format date helper matching wireframe style (DD-MM-YYYY)
  const formatRevisionDate = (isoStr: string) => {
    try {
      const d = new Date(isoStr);
      const day = String(d.getDate()).padStart(2, "0");
      const month = String(d.getMonth() + 1).padStart(2, "0");
      const year = d.getFullYear();
      return `${day}-${month}-${year}`;
    } catch {
      return isoStr;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner matching Wireframe */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-purple-950/30 via-[#0c0a22] to-indigo-950/30 border border-white/10 shadow-xl backdrop-blur-xl">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-tr from-purple-500/20 via-indigo-500/20 to-[#D4FF58]/10 border border-purple-500/30 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(168,85,247,0.2)]">
            <History className="h-6 w-6 text-[#D4FF58]" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>Revision Management</span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4FF58]/10 text-[#D4FF58] border border-[#D4FF58]/30 font-mono font-semibold">
                SYSTEM SNAPSHOTS
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Inspect historical configuration baselines, compare state changes with interactive diff views, and reverse modifications on demand.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadRevisions}
          disabled={isLoading}
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition-all text-xs font-semibold self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin text-[#D4FF58]" : ""}`} />
          <span>Refresh Revisions</span>
        </button>
      </div>

      {/* Main Container matching Wireframe Image 3 */}
      <div className="p-6 rounded-3xl bg-[#0c0a22]/80 border border-white/10 shadow-2xl backdrop-blur-xl space-y-6">
        <div className="pb-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-white tracking-tight">System Revisions Timeline</h3>
            <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-white/5 text-slate-400 border border-white/10">
              {revisions.length} recorded
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono">
            <span className="h-2 w-2 rounded-full bg-[#D4FF58] animate-pulse" />
            <span>State Tracking Active</span>
          </div>
        </div>

        {/* Loading state */}
        {isLoading && revisions.length === 0 ? (
          <div className="py-20 text-center text-slate-400 text-xs">
            <RefreshCw className="h-6 w-6 text-[#D4FF58] animate-spin mx-auto mb-3" />
            <span>Loading system revisions registry...</span>
          </div>
        ) : revisions.length === 0 ? (
          <div className="py-16 text-center text-slate-500 text-xs">
            No revisions recorded in the database yet.
          </div>
        ) : (
          /* Stacked Revisions Cards (RV-02, RV-01) matching Wireframe */
          <div className="space-y-5">
            {revisions.map((rev) => {
              const formattedDate = formatRevisionDate(rev.created_at);

              return (
                <div
                  key={rev.id}
                  className="rounded-2xl bg-[#0e0c24] border border-white/15 p-6 shadow-xl hover:border-indigo-500/40 transition-all space-y-4 group"
                >
                  {/* Top Bar: RV-XX and Date matching wireframe */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-extrabold text-xl text-white tracking-tight">
                        {rev.id}
                      </span>
                      <span className="font-mono text-xs text-[#D4FF58] font-bold px-2.5 py-0.5 rounded-lg bg-[#D4FF58]/10 border border-[#D4FF58]/20 flex items-center gap-1.5">
                        <Calendar className="h-3 w-3" />
                        <span>{formattedDate}</span>
                      </span>
                      {rev.is_reversed && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          REVERSED
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-400 font-mono flex items-center gap-2">
                      <User className="h-3.5 w-3.5 text-slate-500" />
                      <span>{rev.author}</span>
                    </div>
                  </div>

                  {/* Inner Box / Details */}
                  <div className="p-4 rounded-xl bg-white/[0.02] border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="font-bold text-sm text-white">{rev.title}</div>
                      {rev.description && (
                        <div className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                          {rev.description}
                        </div>
                      )}
                      <div className="text-[11px] font-mono text-indigo-400 pt-1">
                        Scope: <span className="text-slate-300 font-semibold">{rev.target_type}</span>
                      </div>
                    </div>

                    {/* Actions: "reverse" button and "diff view" connection matching wireframe */}
                    <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                      {/* Wireframe Button: "reverse" */}
                      <button
                        type="button"
                        onClick={() => handleOpenDiff(rev.id)}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs shadow-md transition-all ${
                          rev.is_reversed
                            ? "bg-white/10 text-slate-400 hover:bg-white/15"
                            : "bg-[#D4FF58] hover:bg-[#bceb42] text-black shadow-[0_0_15px_rgba(212,255,88,0.25)] hover:scale-105"
                        }`}
                        title="Open diff view & reverse changes"
                      >
                        <RotateCcw className="h-3.5 w-3.5 stroke-[2.5]" />
                        <span>reverse</span>
                      </button>

                      {/* Wireframe Arrow / annotation link: "- diff view" */}
                      <button
                        type="button"
                        onClick={() => handleOpenDiff(rev.id)}
                        className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors group/link py-1"
                        title="Inspect line-by-line diff changes"
                      >
                        <span className="text-slate-500 group-hover/link:text-[#D4FF58] transition-colors font-mono font-bold">—</span>
                        <Eye className="h-3.5 w-3.5 text-slate-400 group-hover/link:text-[#D4FF58] transition-colors" />
                        <span className="underline decoration-slate-600 hover:decoration-[#D4FF58]">diff view</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Interactive Diff View Modal */}
      {isModalOpen && (
        <DiffViewModal
          diffData={selectedDiff}
          isLoading={isLoadingDiff}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedDiff(null);
          }}
          onRevisionReversed={handleRevisionReversed}
        />
      )}
    </div>
  );
}
