import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowUp,
  Briefcase,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FilePlus2,
  FileText,
  GitCompare,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Paperclip,
  Search,
  Sparkles,
  Square,
  Trash2,
  UploadCloud,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "../api/client";
import { formatBytes } from "../components/ui";
import type { ChatMessageItem, DocumentItem, DocumentPage } from "../types";

const STARS = Array.from({ length: 42 }, (_, i) => ({
  id: i,
  left: `${(i * 37 + 13) % 100}%`,
  top: `${(i * 53 + 7) % 100}%`,
  size: i % 5 === 0 ? 2.5 : 1.5,
  delay: (i % 7) * 0.6,
  duration: 3 + (i % 4),
}));

function FormattedText({ text, activeFilename }: { text: string; activeFilename?: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-2 text-[14px] leading-relaxed text-slate-200">
      {lines.map((line, lIdx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={lIdx} className="h-1" />;
        const cleanHeading = trimmed.replace(/^#{1,4}\s+/, "");
        const isHeading = /^#{1,4}\s+/.test(trimmed);
        const tokens = (isHeading ? cleanHeading : line).split(/(\*\*[^*]+\*\*|_[^_]+_)/g);

        return (
          <p
            key={lIdx}
            className={`whitespace-pre-wrap ${isHeading ? "text-[15px] font-semibold text-white pt-1" : ""}`}
          >
            {tokens.map((tok, tIdx) => {
              if (tok.startsWith("**") && tok.endsWith("**")) {
                return (
                  <strong key={tIdx} className="font-semibold text-white">
                    {tok.slice(2, -2)}
                  </strong>
                );
              }
              if (tok.startsWith("_") && tok.endsWith("_")) {
                return (
                  <em key={tIdx} className="text-slate-400 italic">
                    {tok.slice(1, -1)}
                  </em>
                );
              }
              return <React.Fragment key={tIdx}>{tok}</React.Fragment>;
            })}
          </p>
        );
      })}
      {activeFilename && (
        <p className="pt-2 text-xs italic text-slate-400">
          All insights are derived exclusively from the active file <strong className="text-slate-300">{activeFilename}</strong>.
        </p>
      )}
    </div>
  );
}

function HighlightedPageText({ text, query }: { text: string; query: string }) {
  if (!query.trim()) {
    return <span className="whitespace-pre-wrap">{text || "(Empty page)"}</span>;
  }
  const safe = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = (text || "").split(new RegExp(`(${safe})`, "gi"));
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((p, i) =>
        p.toLowerCase() === query.toLowerCase() ? (
          <mark key={i} className="rounded bg-indigo-500/40 px-0.5 text-white ring-1 ring-indigo-400">
            {p}
          </mark>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </span>
  );
}

export function DocuGeniePage({
  documents,
  onRefresh,
}: {
  documents: DocumentItem[];
  onRefresh: () => Promise<void>;
}) {
  // Clean session-scoped workspace: starts empty ("No documents attached") like DocuGenie
  const [attachedIds, setAttachedIds] = useState<number[]>([]);
  const [activeDocId, setActiveDocId] = useState<number | null>(null);
  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [sessionId, setSessionId] = useState<number | undefined>(undefined);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [isDraggingGlobal, setIsDraggingGlobal] = useState(false);

  // Preview Panel state
  const [showPreview, setShowPreview] = useState(false);
  const [previewDock, setPreviewDock] = useState<"left" | "right" | "fullscreen">("right");
  const [previewMode, setPreviewMode] = useState<"visual" | "text">("visual");
  const [previewWidth, setPreviewWidth] = useState(480);
  const [zoomScale, setZoomScale] = useState(100);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);

  // In-document search (Ctrl + F)
  const [showDocSearch, setShowDocSearch] = useState(false);
  const [docSearchQuery, setDocSearchQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<{ page_number: number; snippet: string }[]>([]);
  const [currentMatchIdx, setCurrentMatchIdx] = useState(0);

  // Text selection floating tooltip
  const [selectionMenu, setSelectionMenu] = useState<{ text: string; x: number; y: number } | null>(null);

  // Fullscreen Copilot modal
  const [showCopilotModal, setShowCopilotModal] = useState(false);
  const [copilotInput, setCopilotInput] = useState("");

  // Add More Text modal
  const [showAddTextModal, setShowAddTextModal] = useState(false);
  const [extraText, setExtraText] = useState("");
  const [savingText, setSavingText] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const resizingRef = useRef(false);

  const attachedDocs = documents.filter((d) => attachedIds.includes(d.id));
  const activeDoc = attachedDocs.find((d) => d.id === activeDocId) || attachedDocs[0] || null;
  const totalSize = attachedDocs.reduce((acc, d) => acc + (d.file_size || 0), 0);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    if (!activeDoc?.id) {
      setPages([]);
      return;
    }
    setPreviewMode(activeDoc.file_type === "pdf" ? "visual" : "text");
    api
      .getDocumentPages(activeDoc.id)
      .then((res) => setPages(res.pages))
      .catch(() => setPages([]));
  }, [activeDoc?.id, activeDoc?.word_count]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Keyboard shortcuts: Ctrl+F, Ctrl+K, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && showPreview) {
        e.preventDefault();
        setPreviewMode("text");
        setShowDocSearch(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && previewDock === "fullscreen") {
        e.preventDefault();
        setShowCopilotModal((v) => !v);
      } else if (e.key === "Escape") {
        if (showCopilotModal) setShowCopilotModal(false);
        else if (showDocSearch) {
          setShowDocSearch(false);
          setDocSearchQuery("");
        } else if (previewDock === "fullscreen") {
          setPreviewDock("right");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showPreview, previewDock, showCopilotModal, showDocSearch]);

  // In-document search
  useEffect(() => {
    if (!activeDoc?.id || !docSearchQuery.trim()) {
      setSearchMatches([]);
      setCurrentMatchIdx(0);
      return;
    }
    const t = setTimeout(() => {
      api
        .searchDocument(activeDoc.id, docSearchQuery.trim())
        .then((res) => {
          setSearchMatches(res.matches);
          setCurrentMatchIdx(0);
        })
        .catch(() => setSearchMatches([]));
    }, 180);
    return () => clearTimeout(t);
  }, [activeDoc?.id, docSearchQuery]);

  // Split-pane drag resize
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      if (previewDock === "right") {
        setPreviewWidth(Math.min(780, Math.max(320, window.innerWidth - e.clientX)));
      } else if (previewDock === "left") {
        setPreviewWidth(Math.min(780, Math.max(320, e.clientX)));
      }
    };
    const onMouseUp = () => {
      resizingRef.current = false;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [previewDock]);

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append("files", f));
      const res = await fetch("/api/documents/upload?sync=true", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.detail?.message || data.detail || "Upload failed");
        return;
      }
      await onRefresh();
      const newDocs: DocumentItem[] = data.documents || [];
      if (newDocs.length > 0) {
        setAttachedIds((prev) => Array.from(new Set([...prev, ...newDocs.map((d) => d.id)])));
        setActiveDocId(newDocs[0].id);
        showToast(`Attached ${newDocs.length} document(s)`);
      }
    } catch (err: any) {
      showToast(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDetachDocument = (docId: number) => {
    setAttachedIds((prev) => prev.filter((id) => id !== docId));
    if (activeDocId === docId) setActiveDocId(null);
    showToast("Removed from workspace");
  };

  const handleListen = (idx: number, text: string) => {
    if (!("speechSynthesis" in window)) {
      showToast("Text-to-speech not supported in this browser");
      return;
    }
    window.speechSynthesis.cancel();
    if (speakingIdx === idx) {
      setSpeakingIdx(null);
      return;
    }
    const clean = text.replace(/[*_`#]/g, "");
    const utter = new SpeechSynthesisUtterance(clean);
    utter.onend = () => setSpeakingIdx(null);
    utter.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    window.speechSynthesis.speak(utter);
  };

  const handleSendQuery = async (textOverride?: string) => {
    const q = (textOverride ?? question).trim();
    if (!q || loading) return;
    if (attachedDocs.length === 0) {
      showToast("Drop or attach a document first");
      return;
    }

    if (!textOverride) setQuestion("");
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setLoading(true);
    try {
      const docIds = activeDoc ? [activeDoc.id] : attachedDocs.map((d) => d.id);
      const res = await api.chat({
        question: q,
        document_ids: docIds,
        session_id: sessionId,
        top_k: 5,
      });
      setSessionId(res.session_id);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          citations: res.citations,
          model_used: res.model_used,
        },
      ]);
    } catch (err: any) {
      showToast(err.message || "Query failed");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickChip = async (
    action: "summarize" | "compare" | "key_points" | "exec_brief" | "conflicts" | "explain" | "ask",
    promptLabel: string,
    selectedText?: string
  ) => {
    if (loading) return;
    if (action === "compare" && attachedDocs.length < 2) {
      showToast("Attach at least 2 documents to compare");
      return;
    }
    if (!selectedText && attachedDocs.length === 0) {
      showToast("Attach a document first");
      return;
    }

    setMessages((prev) => [...prev, { role: "user", content: promptLabel }]);
    setLoading(true);
    try {
      const targetIds =
        action === "compare" || action === "conflicts"
          ? attachedDocs.slice(0, 2).map((d) => d.id)
          : activeDoc
          ? [activeDoc.id]
          : attachedDocs.map((d) => d.id);

      const res = await api.aiAction({
        action,
        document_ids: targetIds,
        selected_text: selectedText,
      });

      if (res.comparison) {
        const c = res.comparison;
        const body =
          `**Comparison: ${c.doc_a.filename} vs ${c.doc_b.filename}**\n\n` +
          `1. **Semantic Similarity:** ${(c.semantic_similarity * 100).toFixed(1)}% (Lexical: ${(c.lexical_similarity * 100).toFixed(1)}%)\n` +
          `2. **Financial Differences:** ${c.doc_a.filename} (${c.financial_values.only_in_doc_a.join(", ") || "None"}) vs ${c.doc_b.filename} (${c.financial_values.only_in_doc_b.join(", ") || "None"})\n` +
          `3. **Date/Deadline Differences:** ${c.dates_and_deadlines.only_in_doc_a.join(", ") || "None"} vs ${c.dates_and_deadlines.only_in_doc_b.join(", ") || "None"}\n` +
          `4. **Potential Contradictions:** ${c.potential_contradictions.length}\n\n` +
          `_${c.legal_disclaimer}_`;
        setMessages((prev) => [...prev, { role: "assistant", content: body }]);
      } else {
        setMessages((prev) => [...prev, { role: "assistant", content: res.content || "No output." }]);
      }
    } catch (err: any) {
      showToast(err.message || "Action failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAddedText = async () => {
    if (!activeDoc || !extraText.trim()) return;
    setSavingText(true);
    try {
      const res = await api.appendText(activeDoc.id, extraText.trim(), false);
      setPages(res.pages);
      await onRefresh();
      setExtraText("");
      setShowAddTextModal(false);
      setPreviewMode("text");
      setShowPreview(true);
      showToast("Text appended & re-indexed");
    } catch (err: any) {
      showToast(err.message || "Failed to append text");
    } finally {
      setSavingText(false);
    }
  };

  const handleClearChat = async () => {
    window.speechSynthesis?.cancel();
    setSpeakingIdx(null);
    if (sessionId) {
      api.deleteChatSession(sessionId).catch(() => {});
    }
    setSessionId(undefined);
    setMessages([]);
    showToast("Started new conversation");
  };

  const handlePreviewMouseUp = () => {
    const sel = window.getSelection();
    const txt = sel?.toString().trim() || "";
    if (txt.length >= 10 && sel && sel.rangeCount > 0) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      setSelectionMenu({
        text: txt.slice(0, 2000),
        x: Math.min(window.innerWidth - 290, Math.max(16, rect.left)),
        y: Math.max(16, rect.top - 46),
      });
    } else {
      setSelectionMenu(null);
    }
  };

  const PreviewPanel = showPreview && activeDoc && (
    <aside
      style={previewDock === "fullscreen" ? undefined : { width: previewWidth }}
      className={`flex flex-col overflow-hidden border-white/10 bg-[#0b0d1b]/95 backdrop-blur-xl ${
        previewDock === "fullscreen"
          ? "fixed inset-0 z-40"
          : previewDock === "left"
          ? "border-r"
          : "border-l"
      }`}
    >
      {/* Document Tabs Bar */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.07] bg-[#080a16] px-3 py-2">
        {attachedDocs.map((doc) => (
          <button
            key={doc.id}
            onClick={() => setActiveDocId(doc.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              activeDoc.id === doc.id
                ? "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-500/40"
                : "text-slate-400 hover:bg-white/[0.05] hover:text-slate-200"
            }`}
          >
            <FileText className="h-3 w-3" />
            <span className="max-w-[130px] truncate">{doc.filename}</span>
          </button>
        ))}
      </div>

      {/* Preview Header & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-white">{activeDoc.filename}</div>
          <div className="text-[11px] text-slate-400">{pages.length} Pages</div>
        </div>

        <div className="flex items-center gap-1">
          {activeDoc.file_type === "pdf" && (
            <div className="mr-1 flex rounded-lg border border-white/[0.08] bg-white/[0.03] p-0.5 text-[10px]">
              <button
                onClick={() => setPreviewMode("visual")}
                className={`rounded px-2 py-0.5 ${previewMode === "visual" ? "bg-indigo-500/30 text-white" : "text-slate-400"}`}
              >
                PDF
              </button>
              <button
                onClick={() => setPreviewMode("text")}
                className={`rounded px-2 py-0.5 ${previewMode === "text" ? "bg-indigo-500/30 text-white" : "text-slate-400"}`}
              >
                Text
              </button>
            </div>
          )}

          <button
            onClick={() => {
              setPreviewMode("text");
              setShowDocSearch((v) => !v);
            }}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.07] hover:text-white"
            title="Search inside document (Ctrl + F)"
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 flex items-center rounded-lg border border-white/[0.08] bg-white/[0.03] p-0.5">
            <button
              onClick={() => setPreviewDock("left")}
              className={`rounded p-1 ${previewDock === "left" ? "bg-indigo-500/30 text-white" : "text-slate-400"}`}
              title="Dock Preview to Left"
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setPreviewDock("right")}
              className={`rounded p-1 ${previewDock === "right" ? "bg-indigo-500/30 text-white" : "text-slate-400"}`}
              title="Dock Preview to Right"
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setPreviewDock(previewDock === "fullscreen" ? "right" : "fullscreen")}
              className={`rounded p-1 ${previewDock === "fullscreen" ? "bg-indigo-500/30 text-white" : "text-slate-400"}`}
              title="Fullscreen Immersive Reader"
            >
              {previewDock === "fullscreen" ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          <button
            onClick={() => setZoomScale((z) => Math.max(75, z - 10))}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.07]"
            title="Zoom Out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setZoomScale(100)}
            className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-300 hover:bg-white/[0.07]"
            title="Click to Fit Width / Reset Zoom"
          >
            {zoomScale === 100 ? "Fit" : `${zoomScale}%`}
          </button>
          <button
            onClick={() => setZoomScale((z) => Math.min(150, z + 10))}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.07]"
            title="Zoom In"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={() => setShowAddTextModal(true)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.07] hover:text-indigo-300"
            title="Add more text"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
          </button>

          <a href={`/api/documents/${activeDoc.id}/download`} download>
            <button
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.07] hover:text-white"
              title="Download active file"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          </a>
          <button
            onClick={() => {
              setPreviewDock("right");
              setShowPreview(false);
            }}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.07] hover:text-white"
            title="Close preview (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Expandable Ctrl+F Search Box */}
      {showDocSearch && (
        <div className="flex items-center gap-2 border-b border-white/[0.07] bg-[#080a16] px-3.5 py-2">
          <Search className="h-3.5 w-3.5 text-slate-400" />
          <input
            value={docSearchQuery}
            onChange={(e) => setDocSearchQuery(e.target.value)}
            placeholder="Find in document..."
            className="flex-1 bg-transparent text-xs text-white outline-none"
            autoFocus
          />
          <span className="rounded bg-white/[0.07] px-2 py-0.5 text-[10px] text-slate-300">
            {searchMatches.length > 0 ? `${currentMatchIdx + 1}/${searchMatches.length}` : "0/0"}
          </span>
          <button
            onClick={() => setCurrentMatchIdx((i) => Math.max(0, i - 1))}
            className="rounded p-1 text-slate-400 hover:bg-white/[0.07]"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setCurrentMatchIdx((i) => Math.min(Math.max(0, searchMatches.length - 1), i + 1))}
            className="rounded p-1 text-slate-400 hover:bg-white/[0.07]"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => {
              setShowDocSearch(false);
              setDocSearchQuery("");
            }}
            className="rounded p-1 text-slate-400 hover:bg-white/[0.07]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Visual PDF or Extracted Text Reader */}
      {previewMode === "visual" && activeDoc.file_type === "pdf" ? (
        <iframe
          src={`/api/documents/${activeDoc.id}/download?inline=true#zoom=${zoomScale}`}
          title={activeDoc.filename}
          className="h-full w-full flex-1 bg-slate-900"
        />
      ) : (
        <div
          onMouseUp={handlePreviewMouseUp}
          style={{ fontSize: `${zoomScale}%` }}
          className="flex-1 space-y-4 overflow-y-auto p-4 select-text"
        >
          {pages.map((p) => (
            <div key={p.page_number} className="rounded-xl border border-white/[0.07] bg-[#111428]/80 p-4">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-indigo-400">
                Page {p.page_number}
              </div>
              <div className="text-xs leading-relaxed text-slate-300">
                <HighlightedPageText text={p.text} query={docSearchQuery} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Floating Copilot Trigger in Fullscreen Mode */}
      {previewDock === "fullscreen" && (
        <button
          onClick={() => setShowCopilotModal(true)}
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xl shadow-indigo-500/30 hover:bg-indigo-500"
        >
          ✦ Ask DocuGenie
        </button>
      )}
    </aside>
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingGlobal(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingGlobal(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingGlobal(false);
        handleUploadFiles(e.dataTransfer.files);
      }}
      className="relative flex h-screen flex-col overflow-hidden bg-[#060711] text-slate-100"
    >
      {/* Cosmic Nebula + Twinkling Starfield Background */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <motion.div
          animate={{ scale: [1, 1.08, 1], opacity: [0.35, 0.5, 0.35] }}
          transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-40 left-1/4 h-[520px] w-[520px] rounded-full bg-indigo-600/25 blur-[150px]"
        />
        <motion.div
          animate={{ scale: [1, 1.12, 1], opacity: [0.25, 0.4, 0.25] }}
          transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -bottom-48 right-1/4 h-[520px] w-[520px] rounded-full bg-violet-600/20 blur-[150px]"
        />
        {STARS.map((s) => (
          <motion.span
            key={s.id}
            animate={{ opacity: [0.15, 0.75, 0.15] }}
            transition={{ duration: s.duration, delay: s.delay, repeat: Infinity, ease: "easeInOut" }}
            style={{ left: s.left, top: s.top, width: s.size, height: s.size }}
            className="absolute rounded-full bg-indigo-200/70"
          />
        ))}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.pptx,.png,.jpg,.jpeg"
        onChange={(e) => handleUploadFiles(e.target.files)}
      />

      {/* Global Drag & Drop Overlay */}
      {isDraggingGlobal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-indigo-950/80 backdrop-blur-sm">
          <div className="rounded-2xl border-2 border-dashed border-indigo-400 bg-[#0d1024] px-12 py-10 text-center">
            <UploadCloud className="mx-auto h-10 w-10 text-indigo-400" />
            <p className="mt-3 text-base font-semibold text-white">Drop documents to import</p>
          </div>
        </div>
      )}

      {/* 1. TOP HEADER BAR */}
      <header className="relative z-10 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.06] bg-[#090b18]/75 px-5 backdrop-blur-md">
        <div className="flex items-center gap-2 font-semibold tracking-tight text-white">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-500/20 text-indigo-400">
            ✦
          </span>
          <span>DocuGenie</span>
        </div>

        {/* Center Status Pill */}
        <div className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.04] px-3.5 py-1 text-xs text-slate-300">
          <span
            className={`h-2 w-2 rounded-full ${
              attachedDocs.length > 0 ? "bg-emerald-400 shadow-sm shadow-emerald-400" : "bg-slate-500"
            }`}
          />
          <span>
            {attachedDocs.length === 0
              ? "No documents attached"
              : `${attachedDocs.length} document${attachedDocs.length > 1 ? "s" : ""} (${formatBytes(totalSize)})`}
          </span>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              if (attachedDocs.length === 0) showToast("Upload a document to preview");
              else setShowPreview((v) => !v);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
          >
            <PanelRight className="h-3.5 w-3.5 text-slate-400" />
            Preview
            <span className="rounded bg-indigo-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
              {attachedDocs.length}
            </span>
          </button>

          <button
            onClick={() => {
              if (!sessionId) showToast("Start a conversation first to export");
              else window.open(`/api/chat/sessions/${sessionId}/export`, "_blank");
            }}
            className="rounded-lg border border-white/[0.08] bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/[0.08]"
            title="Export conversation to Markdown (.md)"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={handleClearChat}
            className="rounded-lg border border-white/[0.08] bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/[0.08] hover:text-rose-300"
            title="Start new conversation"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* 2. MAIN SPLIT WORKSPACE */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {previewDock === "left" && PreviewPanel}
        {previewDock === "left" && showPreview && (
          <div
            onMouseDown={() => (resizingRef.current = true)}
            className="w-1 cursor-col-resize bg-transparent hover:bg-indigo-500/40"
          />
        )}

        {/* CENTER CHAT & WORKSPACE */}
        <section className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-4 py-6">
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.length === 0 ? (
                attachedDocs.length === 0 ? (
                  /* Empty State Dropzone */
                  <div className="flex min-h-[55vh] flex-col items-center justify-center gap-4">
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full max-w-lg cursor-pointer rounded-2xl border border-dashed border-indigo-400/35 bg-[#0f1123]/70 p-12 text-center transition hover:border-indigo-400/70 hover:bg-[#13162e]/80"
                    >
                      <UploadCloud className="mx-auto h-10 w-10 text-indigo-400" />
                      <h2 className="mt-4 text-base font-semibold text-white">
                        {uploading ? "Processing document..." : "Drop files here, or click to browse"}
                      </h2>
                      <p className="mt-1.5 text-xs text-slate-400">PDF · DOCX · TXT · CSV · Markdown</p>
                    </div>
                  </div>
                ) : (
                  /* Active Workspace Hero */
                  <div className="flex min-h-[48vh] flex-col items-center justify-center text-center">
                    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      Ready for Analysis — Documents active in workspace
                    </div>
                    <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                      {attachedDocs.map((doc) => (
                        <div
                          key={doc.id}
                          onClick={() => {
                            setActiveDocId(doc.id);
                            setShowPreview(true);
                          }}
                          className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#101326]/90 px-3.5 py-2.5 text-left transition hover:border-indigo-400/50"
                        >
                          <FileText className="h-4 w-4 text-indigo-400" />
                          <div>
                            <div className="text-xs font-medium text-white">{doc.filename}</div>
                            <div className="text-[10px] text-slate-400">
                              {doc.page_count}p · {formatBytes(doc.file_size)}
                            </div>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDetachDocument(doc.id);
                            }}
                            className="ml-1 text-slate-500 hover:text-rose-400"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              ) : (
                messages.map((m, idx) => (
                  <motion.div
                    key={idx}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    {m.role === "user" ? (
                      <div className="max-w-lg rounded-2xl bg-[#343063]/85 px-4 py-2.5 text-sm text-white shadow-sm">
                        {m.content}
                      </div>
                    ) : (
                      <div className="w-full space-y-3">
                        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                          <span>✦ RESPONSE</span>
                          <div className="flex items-center gap-3">
                            <button
                              onClick={() => handleListen(idx, m.content)}
                              className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                            >
                              {speakingIdx === idx ? (
                                <>
                                  <Square className="h-3 w-3 text-indigo-400" />
                                  Stop
                                </>
                              ) : (
                                <>
                                  <Volume2 className="h-3 w-3" />
                                  Listen
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(m.content);
                                setCopiedIdx(idx);
                                setTimeout(() => setCopiedIdx(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
                            >
                              {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                              {copiedIdx === idx ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                        <FormattedText text={m.content} activeFilename={activeDoc?.filename} />
                      </div>
                    )}
                  </motion.div>
                ))
              )}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-indigo-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing document...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Bottom Prompt Card (#inputCard) */}
          <div className="px-4 pb-4 pt-2">
            <div className="mx-auto max-w-3xl">
              <div className="rounded-2xl border border-indigo-500/35 bg-[#0e1022]/90 p-3 shadow-2xl shadow-indigo-950/50 backdrop-blur-md">
                {/* Attachments Tray */}
                {attachedDocs.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {attachedDocs.map((doc) => (
                      <span
                        key={doc.id}
                        onClick={() => setActiveDocId(doc.id)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] transition ${
                          activeDoc?.id === doc.id
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-300"
                        }`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        {doc.filename}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDetachDocument(doc.id);
                          }}
                          className="ml-0.5 text-slate-400 hover:text-white"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <textarea
                  rows={2}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSendQuery();
                    }
                  }}
                  placeholder="Ask a question or request a summary..."
                  className="w-full resize-none bg-transparent px-1 py-1 text-sm text-white placeholder-slate-500 outline-none"
                />

                {/* Quick AI Action Chips + Send Button */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: "Attach", icon: Paperclip, title: "Add documents", fn: () => fileInputRef.current?.click() },
                      { label: "Summarize", icon: Sparkles, title: "Generate summary", fn: () => handleQuickChip("summarize", `Summarize ${activeDoc?.filename || "document"}`) },
                      { label: "Compare", icon: GitCompare, title: "Compare documents", fn: () => handleQuickChip("compare", "Compare uploaded documents") },
                      { label: "Key Points", icon: ListChecks, title: "Extract key data", fn: () => handleQuickChip("key_points", `Extract key points from ${activeDoc?.filename || "document"}`) },
                      { label: "Exec Brief", icon: Briefcase, title: "Executive Brief", fn: () => handleQuickChip("exec_brief", `Executive brief for ${activeDoc?.filename || "document"}`) },
                      { label: "Conflicts", icon: AlertTriangle, title: "Detect conflicts & discrepancies", fn: () => handleQuickChip("conflicts", "Detect conflicts and discrepancies") },
                    ].map((chip) => {
                      const Icon = chip.icon;
                      return (
                        <button
                          key={chip.label}
                          type="button"
                          title={chip.title}
                          onClick={chip.fn}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-indigo-400/50 hover:bg-indigo-500/15 hover:text-white"
                        >
                          <Icon className="h-3 w-3" />
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSendQuery()}
                    disabled={loading || !question.trim()}
                    title="Send query (Enter)"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-500 text-white transition hover:bg-indigo-400 disabled:opacity-40"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="mt-1.5 text-center text-[10px] text-slate-500">
                Press Enter ↵ to send · Shift + Enter for new line
              </p>
            </div>
          </div>
        </section>

        {previewDock === "right" && showPreview && (
          <div
            onMouseDown={() => (resizingRef.current = true)}
            className="w-1 cursor-col-resize bg-transparent hover:bg-indigo-500/40"
          />
        )}
        {previewDock === "right" && PreviewPanel}
        {previewDock === "fullscreen" && PreviewPanel}
      </div>

      {/* Text Selection Tooltip */}
      {selectionMenu && (
        <div
          style={{ left: selectionMenu.x, top: selectionMenu.y }}
          className="fixed z-50 flex items-center gap-1 rounded-xl border border-indigo-400/35 bg-[#12152c] p-1 shadow-xl"
        >
          <button
            onClick={() => {
              const txt = selectionMenu.text;
              setSelectionMenu(null);
              if (previewDock === "fullscreen") setPreviewDock("right");
              handleQuickChip("ask", `Ask about: "${txt.slice(0, 60)}..."`, txt);
            }}
            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white"
          >
            ✦ Ask DocuGenie
          </button>
          <button
            onClick={() => {
              const txt = selectionMenu.text;
              setSelectionMenu(null);
              if (previewDock === "fullscreen") setPreviewDock("right");
              handleQuickChip("summarize", "Summarize selection", txt);
            }}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
          >
            Summarize
          </button>
          <button
            onClick={() => {
              const txt = selectionMenu.text;
              setSelectionMenu(null);
              if (previewDock === "fullscreen") setPreviewDock("right");
              handleQuickChip("explain", "Explain selection", txt);
            }}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
          >
            Explain
          </button>
          <button
            onClick={() => {
              navigator.clipboard.writeText(selectionMenu.text);
              setSelectionMenu(null);
              showToast("Copied selection");
            }}
            className="rounded-lg px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10"
          >
            Copy
          </button>
        </div>
      )}

      {/* Fullscreen Copilot Modal */}
      {showCopilotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-indigo-500/30 bg-[#101326] p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-sm font-semibold text-white">✦ DocuGenie Copilot</span>
              <button onClick={() => setShowCopilotModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-400">Ask anything about the document you&apos;re reading.</p>
            <textarea
              rows={3}
              value={copilotInput}
              onChange={(e) => setCopilotInput(e.target.value)}
              placeholder="Ask about this document..."
              className="mt-3 w-full rounded-xl border border-white/10 bg-[#080a16] p-3 text-sm text-white outline-none focus:border-indigo-500"
            />
            <div className="mt-3 flex justify-end gap-2">
              <button
                onClick={() => setShowCopilotModal(false)}
                className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
              <button
                onClick={() => {
                  if (!copilotInput.trim()) return;
                  const q = copilotInput.trim();
                  setCopilotInput("");
                  setShowCopilotModal(false);
                  setPreviewDock("right");
                  handleSendQuery(q);
                }}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Ask
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add More Text Modal */}
      <AnimatePresence>
        {showAddTextModal && activeDoc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          >
            <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#101326] p-5 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Add More Text to {activeDoc.filename}</h3>
                <button onClick={() => setShowAddTextModal(false)} className="text-slate-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <textarea
                rows={6}
                value={extraText}
                onChange={(e) => setExtraText(e.target.value)}
                placeholder="Type or paste additional text to append and index..."
                className="mt-3 w-full rounded-xl border border-white/10 bg-[#080a16] p-3 text-sm text-white outline-none focus:border-indigo-500"
              />
              <div className="mt-3 flex justify-end gap-2">
                <button
                  onClick={() => setShowAddTextModal(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveAddedText}
                  disabled={savingText || !extraText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
                >
                  {savingText ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FilePlus2 className="h-3.5 w-3.5" />}
                  Save & Re-Index
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Container */}
      {toast && (
        <div className="fixed bottom-5 left-5 z-50 rounded-xl border border-indigo-400/30 bg-[#12152c] px-4 py-2.5 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
