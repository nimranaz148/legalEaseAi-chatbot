"use client";

import React, { useState, useRef } from "react";
import {
  Database,
  UploadCloud,
  FileText,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Layers,
  ArrowRight,
  Sparkles,
  Cpu,
} from "lucide-react";
import { createKnowledgeBase, uploadDocumentToKnowledgeBase } from "@/lib/api";
import { KnowledgeBase } from "@/types/api";

interface CreateKnowledgeBaseModalProps {
  onClose: () => void;
  onSuccess: (newKb: KnowledgeBase) => void;
  onInspect: (kbId: string, displayName: string, collectionName: string) => void;
}

export function CreateKnowledgeBaseModal({
  onClose,
  onSuccess,
  onInspect,
}: CreateKnowledgeBaseModalProps) {
  const [displayName, setDisplayName] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentStep, setCurrentStep] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdKb, setCreatedKb] = useState<KnowledgeBase | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setErrorMsg(null);
      // Auto-fill name if empty
      if (!displayName.trim()) {
        const base = file.name.replace(/\.[^/.]+$/, "").replace(/_/g, " ");
        setDisplayName(base);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setErrorMsg("Please enter a name for your knowledge base.");
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);

    try {
      // Step 1: Create Collection in Qdrant & DB
      setCurrentStep("Creating isolated collection in Docker Qdrant...");
      const newKb = await createKnowledgeBase(displayName.trim());

      // Step 2: If file is attached, run ingestion engine
      if (selectedFile) {
        setCurrentStep("Extracting text with PyMuPDF...");
        const timer1 = setTimeout(() => setCurrentStep("Generating semantic chunks & clauses..."), 1200);
        const timer2 = setTimeout(() => setCurrentStep("Generating Gemini 768-dim vector embeddings..."), 2500);

        const uploadRes = await uploadDocumentToKnowledgeBase(newKb.id, selectedFile);
        clearTimeout(timer1);
        clearTimeout(timer2);

        setCurrentStep("Upserted chunks into Qdrant!");
        setCreatedKb(uploadRes.knowledge_base || newKb);
        onSuccess(uploadRes.knowledge_base || newKb);
      } else {
        setCreatedKb(newKb);
        onSuccess(newKb);
      }
    } catch (err: any) {
      const raw = String(err?.detail || err?.message || "Failed to create knowledge base.");
      if (raw.includes("429") || raw.includes("quota")) {
        setErrorMsg("Google Gemini rate limit reached. Please try uploading a document with fewer pages.");
      } else {
        setErrorMsg(raw);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#0e0c26] border border-white/15 rounded-3xl p-6 sm:p-7 shadow-2xl relative animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-[#D4FF58]/10 border border-[#D4FF58]/30 flex items-center justify-center text-[#D4FF58]">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white">Create Knowledge Base</h3>
              <p className="text-[11px] text-slate-400">
                Create an isolated Qdrant collection & ingest legal documents
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Success View */}
        {createdKb ? (
          <div className="py-6 text-center space-y-4">
            <div className="h-14 w-14 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <h4 className="font-extrabold text-base text-white">
                Collection &quot;{createdKb.display_name}&quot; Created!
              </h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Indexed in Docker Qdrant collection:{" "}
                <code className="text-[#D4FF58] font-mono">{createdKb.collection_name}</code>
              </p>
              <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/70 border border-indigo-700 text-indigo-300 text-xs font-mono font-bold">
                <Layers className="h-3.5 w-3.5" />
                <span>{createdKb.chunk_count} Chunks in Qdrant</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 pt-3">
              <button
                type="button"
                onClick={() => onInspect(createdKb.id, createdKb.display_name, createdKb.collection_name)}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-indigo-950/40"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Open & Inspect Chunks</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          /* Form View */
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Collection Name Input */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Collection Name <span className="text-[#D4FF58]">*</span>
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. section 304, Criminal Appeals, Corporate M&A"
                disabled={isProcessing}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-white/15 bg-white/5 text-white placeholder-slate-500 focus:outline-none focus:border-[#D4FF58]/60 focus:ring-1 focus:ring-[#D4FF58]/60"
                required
              />
              <p className="text-[10px] text-slate-500 mt-1">
                A dedicated, isolated vector collection will be initialized in Qdrant for this name.
              </p>
            </div>

            {/* Document Upload (PDF) */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                Upload Document (PDF / Image) <span className="text-slate-500 text-[10px] font-normal">(Optional)</span>
              </label>

              <div
                onClick={() => !isProcessing && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all ${
                  selectedFile
                    ? "border-[#D4FF58]/60 bg-[#D4FF58]/5"
                    : "border-white/15 hover:border-white/30 bg-white/[0.02]"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  onChange={handleFileChange}
                  className="hidden"
                  disabled={isProcessing}
                />

                {selectedFile ? (
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5 text-left truncate">
                      <FileText className="h-6 w-6 text-[#D4FF58] shrink-0" />
                      <div className="truncate">
                        <div className="font-bold text-xs text-white truncate max-w-xs">
                          {selectedFile.name}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {(selectedFile.size / 1024).toFixed(1)} KB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedFile(null);
                      }}
                      className="text-slate-400 hover:text-red-400 p-1"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                    <UploadCloud className="h-6 w-6 text-slate-400" />
                    <span className="text-xs text-slate-300 font-medium">
                      Click to browse or drop legal PDF
                    </span>
                    <span className="text-[10px] text-slate-500 font-mono">
                      PDF, Scanned contracts, Court notices
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Processing Steps Indicator */}
            {isProcessing && (
              <div className="p-3.5 rounded-2xl bg-[#18153d] border border-indigo-500/30 flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-[#D4FF58] shrink-0" />
                <div className="text-xs text-indigo-200">
                  <div className="font-bold">Processing Knowledge Base Engine</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{currentStep}</div>
                </div>
              </div>
            )}

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-800/80 text-red-300 text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isProcessing}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-indigo-700 hover:from-purple-500 hover:to-indigo-600 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-950/50 transition-all hover:scale-[1.01] disabled:opacity-50"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-[#D4FF58]" />
                    <span>Running Engine & Indexing...</span>
                  </>
                ) : (
                  <>
                    <Database className="h-4 w-4 text-[#D4FF58]" />
                    <span>Create Collection & Index</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
