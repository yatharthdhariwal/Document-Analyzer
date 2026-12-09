import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Copy,
  Download,
  FilePlus2,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, formatBytes } from "../components/ui";
import type { ChatMessageItem, DocumentItem, DocumentPage } from "../types";

function FormattedText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <div className="whitespace-pre-wrap leading-7">
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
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
          <mark key={i} className="rounded bg-blue-500/25 px-0.5 text-blue-200">
            {p}
          </mark>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </span>
  );
}

export function ChatbotAnalyzerPage({
  documents,
  onRefresh,
}: {
  documents: DocumentItem[];
  onRefresh: () => Promise<void>;
}) {
  const [activeDocId, setActiveDocId] = useState<number | null>(documents[0]?.id ?? null);
  const [checkedDocIds, setCheckedDocIds] = useState<number[]>([]);
  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [sessionId, setSessionId] = useState<number | undefined>(undefined);
  const [input, setInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Right Document Panel (auto-opens when a document is uploaded/selected)
  const [showDocPanel, setShowDocPanel] = useState(true);
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false);
  const [zoomScale, setZoomScale] = useState(100);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  // In-document search
  const [showDocSearch, setShowDocSearch] = useState(false);
  const [docSearchQuery, setDocSearchQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<{ page_number: number; snippet: string }[]>([]);

  // Text selection tooltip
  const [selectionMenu, setSelectionMenu] = useState<{ text: string; x: number; y: number } | null>(null);

  // Add More Text modal
  const [showAddTextModal, setShowAddTextModal] = useState(false);
  const [extraText, setExtraText] = useState("");
  const [asNewPage, setAsNewPage] = useState(false);
  const [savingText, setSavingText] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeDoc = documents.find((d) => d.id === activeDocId) || documents[0] || null;
  const targetDocIds = checkedDocIds.length > 0 ? checkedDocIds : activeDoc ? [activeDoc.id] : [];

  useEffect(() => {
    if (!activeDoc && documents.length > 0) {
      setActiveDocId(documents[0].id);
    }
  }, [documents, activeDoc]);

  useEffect(() => {
    if (!activeDoc?.id) {
      setPages([]);
      return;
    }
    api
      .getDocumentPages(activeDoc.id)
      .then((res) => setPages(res.pages))
      .catch(() => setPages([]));
  }, [activeDoc?.id, activeDoc?.word_count]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatLoading]);

  useEffect(() => {
    if (!activeDoc?.id || !docSearchQuery.trim()) {
      setSearchMatches([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .searchDocument(activeDoc.id, docSearchQuery.trim())
        .then((res) => setSearchMatches(res.matches))
        .catch(() => setSearchMatches([]));
    }, 200);
    return () => clearTimeout(timer);
  }, [activeDoc?.id, docSearchQuery]);

  const toggleCheckedDoc = (id: number) => {
    setCheckedDocIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const fd = new FormData();
      Array.from(files).forEach((f) => fd.append("files", f));
      const res = await fetch("/api/documents/upload?sync=true", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        const errMsg = data.detail?.message || data.detail || "Upload failed";
        setMessages((prev) => [...prev, { role: "assistant", content: `Upload error: ${errMsg}` }]);
        return;
      }
      await onRefresh();
      const uploaded: DocumentItem | undefined = data.documents?.[0];
      if (uploaded) {
        setActiveDocId(uploaded.id);
        // Always open the uploaded document in the right panel
        setShowDocPanel(true);
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              `Uploaded **${uploaded.filename}** (${uploaded.page_count} page(s), ${uploaded.word_count} words) — now open in the right panel.\n\n` +
              `You can ask any question about it, summarize it, or add more text.`,
          },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `Upload failed: ${err.message}` }]);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSendQuery = async (queryText: string) => {
    if (!queryText.trim() || chatLoading) return;
    if (targetDocIds.length === 0) {
      setMessages((prev) => [
        ...prev,
        { role: "user", content: queryText },
        { role: "assistant", content: "Please upload a document first so I can answer questions about it." },
      ]);
      setInput("");
      return;
    }

    const q = queryText.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setChatLoading(true);

    try {
      const res = await api.chat({
        question: q,
        document_ids: targetDocIds,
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
          confidence_info: res.confidence_info,
          model_used: res.model_used,
          grounded: res.grounded,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  const runQuickAction = async (
    action: "summarize" | "compare" | "key_points" | "exec_brief" | "conflicts" | "explain" | "ask",
    label: string,
    selectedText?: string
  ) => {
    if (chatLoading) return;
    if (action === "compare" && targetDocIds.length < 2) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Select **2 or more documents** using the checkboxes on the left to compare them.",
        },
      ]);
      return;
    }
    if (!selectedText && targetDocIds.length === 0) return;

    setMessages((prev) => [...prev, { role: "user", content: label }]);
    setChatLoading(true);
    try {
      const res = await api.aiAction({
        action,
        document_ids: targetDocIds,
        selected_text: selectedText,
      });

      if (res.comparison) {
        const c = res.comparison;
        const summary =
          `**Comparison: ${c.doc_a.filename} vs ${c.doc_b.filename}**\n\n` +
          `• **Semantic Similarity:** ${(c.semantic_similarity * 100).toFixed(1)}% · **Lexical Similarity:** ${(c.lexical_similarity * 100).toFixed(1)}%\n` +
          `• **Financial Differences:** ${c.doc_a.filename} (${c.financial_values.only_in_doc_a.join(", ") || "None"}) | ${c.doc_b.filename} (${c.financial_values.only_in_doc_b.join(", ") || "None"})\n` +
          `• **Potential Contradictions:** ${c.potential_contradictions.length}\n\n` +
          `_${c.legal_disclaimer}_`;
        setMessages((prev) => [...prev, { role: "assistant", content: summary }]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: res.content || "No response generated." },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleSaveAddedText = async () => {
    if (!activeDoc || !extraText.trim()) return;
    setSavingText(true);
    try {
      const res = await api.appendText(activeDoc.id, extraText.trim(), asNewPage);
      setPages(res.pages);
      await onRefresh();
      const addedPreview = extraText.trim().slice(0, 120);
      setExtraText("");
      setShowAddTextModal(false);
      setShowDocPanel(true);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            `Added text to **${activeDoc.filename}** (${res.document.word_count} words, ${res.document.page_count} page(s)).\n\n` +
            `Added: _"${addedPreview}${addedPreview.length >= 120 ? "..." : ""}"_`,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `Failed to add text: ${err.message}` }]);
    } finally {
      setSavingText(false);
    }
  };

  const handleNewChat = async () => {
    if (sessionId) {
      api.deleteChatSession(sessionId).catch(() => {});
    }
    setSessionId(undefined);
    setMessages([]);
  };

  const handlePreviewMouseUp = () => {
    const sel = window.getSelection();
    const txt = sel?.toString().trim() || "";
    if (txt.length >= 12 && sel && sel.rangeCount > 0) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      setSelectionMenu({
        text: txt.slice(0, 2000),
        x: Math.min(window.innerWidth - 280, Math.max(16, rect.left)),
        y: Math.max(16, rect.top - 48),
      });
    } else {
      setSelectionMenu(null);
    }
  };

  const fullExtractedText = pages.map((p) => `--- Page ${p.page_number} ---\n${p.text}`).join("\n\n");

  return (
    <div className="flex h-[calc(100vh-3.5rem)] gap-3 overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        accept=".pdf,.docx,.txt,.md,.csv,.xlsx,.pptx,.png,.jpg,.jpeg"
        onChange={(e) => handleFileUpload(e.target.files)}
      />

      {/* LEFT SIDEBAR: Gemini-style Clean File & Chat Drawer */}
      {!isFullscreenPreview && (
        <aside className="hidden w-60 shrink-0 flex-col rounded-2xl border border-slate-200/70 bg-white/80 p-3 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#1e1f20]/85 lg:flex">
          <button
            onClick={handleNewChat}
            className="flex items-center gap-2.5 rounded-full bg-slate-100 px-4 py-2.5 text-xs font-medium text-slate-800 transition hover:bg-slate-200 dark:bg-[#282a2c] dark:text-[#e3e3e3] dark:hover:bg-[#333537]"
          >
            <Plus className="h-4 w-4" />
            New chat
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="mt-2 flex items-center gap-2.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.1] dark:text-[#c4c7c5] dark:hover:bg-white/[0.06]"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {uploading ? "Uploading..." : "Upload file"}
          </button>

          <div className="mt-5 mb-2 flex items-center justify-between px-2 text-[11px] font-medium text-slate-500 dark:text-[#9aa0a6]">
            <span>Files ({documents.length})</span>
            {checkedDocIds.length > 0 && (
              <button onClick={() => setCheckedDocIds([])} className="text-blue-500 hover:underline dark:text-[#8ab4f8]">
                Clear ({checkedDocIds.length})
              </button>
            )}
          </div>

          <div className="flex-1 space-y-1 overflow-y-auto pr-1">
            {documents.map((doc) => {
              const isSelected = activeDoc?.id === doc.id;
              const isChecked = checkedDocIds.includes(doc.id);
              return (
                <div
                  key={doc.id}
                  onClick={() => {
                    setActiveDocId(doc.id);
                    setShowDocPanel(true);
                  }}
                  className={`group flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                    isSelected
                      ? "bg-blue-500/10 text-blue-700 dark:bg-[#004a77]/50 dark:text-[#c2e7ff]"
                      : "text-slate-700 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.05]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleCheckedDoc(doc.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="h-3.5 w-3.5 rounded border-slate-400 text-blue-500 dark:border-slate-600 dark:bg-transparent"
                    title="Select for comparing multiple files"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{doc.filename}</div>
                    <div className="text-[10px] opacity-70">
                      {doc.page_count}p · {formatBytes(doc.file_size)}
                    </div>
                  </div>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      await api.deleteDocument(doc.id);
                      if (activeDocId === doc.id) setActiveDocId(null);
                      await onRefresh();
                    }}
                    className="hidden rounded p-1 opacity-60 hover:text-rose-400 hover:opacity-100 group-hover:block"
                    title="Delete file"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      {/* CENTER: Clean Gemini Conversation Column */}
      {!isFullscreenPreview && (
        <main className="flex flex-1 flex-col overflow-hidden rounded-2xl bg-transparent">
          {/* Minimal Header */}
          <div className="flex items-center justify-between px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="truncate text-sm font-medium text-slate-800 dark:text-[#e3e3e3]">
                {activeDoc ? activeDoc.filename : "Documents"}
              </span>
              {activeDoc && (
                <span className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                  · {activeDoc.page_count} page(s)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {sessionId && (
                <a href={`/api/chat/sessions/${sessionId}/export`} download>
                  <button
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-600 transition hover:bg-slate-200/60 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                    title="Export conversation (.md)"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export
                  </button>
                </a>
              )}
              {activeDoc && (
                <button
                  onClick={() => setShowDocPanel((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-600 transition hover:bg-slate-200/60 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                >
                  {showDocPanel ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
                  {showDocPanel ? "Hide document" : "View document"}
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Chat Feed */}
          <div className="flex-1 overflow-y-auto px-4 py-4">
            <div className="mx-auto max-w-3xl space-y-6">
              {messages.length === 0 ? (
                <div className="flex min-h-[52vh] flex-col items-center justify-center text-center">
                  <h1 className="text-3xl font-medium tracking-tight text-slate-800 dark:text-[#e3e3e3]">
                    Hello, what would you like to check?
                  </h1>
                  <p className="mt-2 max-w-md text-sm text-slate-500 dark:text-[#9aa0a6]">
                    {activeDoc
                      ? `"${activeDoc.filename}" is open on the right. Ask any question, summarize it, or add more text.`
                      : "Upload a PDF, Word file, Markdown, or spreadsheet — it will open in the right panel."}
                  </p>

                  <div className="mt-6 flex flex-wrap justify-center gap-2">
                    {!activeDoc ? (
                      <button
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-5 py-2.5 text-xs font-medium text-white transition hover:bg-blue-500 dark:bg-[#a8c7fa] dark:text-[#062e6f]"
                      >
                        <Upload className="h-4 w-4" />
                        Upload a document
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => runQuickAction("summarize", `Summarize ${activeDoc.filename}`)}
                          className="rounded-full border border-slate-200 bg-white/70 px-4 py-2 text-xs text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.1] dark:bg-[#1e1f20]/80 dark:text-[#e3e3e3] dark:hover:bg-[#282a2c]"
                        >
                          Summarize this document
                        </button>
                        <button
                          onClick={() => runQuickAction("key_points", `Key points in ${activeDoc.filename}`)}
                          className="rounded-full border border-slate-200 bg-white/70 px-4 py-2 text-xs text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.1] dark:bg-[#1e1f20]/80 dark:text-[#e3e3e3] dark:hover:bg-[#282a2c]"
                        >
                          Extract key points
                        </button>
                        <button
                          onClick={() => setShowAddTextModal(true)}
                          className="rounded-full border border-slate-200 bg-white/70 px-4 py-2 text-xs text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.1] dark:bg-[#1e1f20]/80 dark:text-[#e3e3e3] dark:hover:bg-[#282a2c]"
                        >
                          Add more text
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {messages.map((m, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2 }}
                      className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      {m.role === "user" ? (
                        <div className="max-w-xl rounded-3xl bg-slate-200/80 px-5 py-3 text-sm text-slate-900 dark:bg-[#282a2c] dark:text-[#e3e3e3]">
                          {m.content}
                        </div>
                      ) : (
                        <div className="w-full space-y-2 text-sm text-slate-800 dark:text-[#e3e3e3]">
                          <FormattedText text={m.content} />

                          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-500 dark:text-[#9aa0a6]">
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(m.content);
                                setCopiedId(idx);
                                setTimeout(() => setCopiedId(null), 1500);
                              }}
                              className="inline-flex items-center gap-1 rounded-full px-2 py-1 hover:bg-slate-200/60 dark:hover:bg-white/[0.08]"
                            >
                              {copiedId === idx ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                              {copiedId === idx ? "Copied" : "Copy"}
                            </button>

                            {m.citations &&
                              m.citations.slice(0, 3).map((c) => (
                                <button
                                  key={c.citation_id}
                                  onClick={() => setShowDocPanel(true)}
                                  className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-300/70 dark:bg-[#1e1f20] dark:text-[#a8c7fa] dark:hover:bg-[#282a2c]"
                                  title={c.excerpt}
                                >
                                  Page {c.page_number}
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}

              {chatLoading && (
                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-[#9aa0a6]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Thinking...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Gemini-style Pill Prompt Box */}
          <div className="px-4 pb-4 pt-2">
            <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200/80 bg-white/90 px-4 py-3 shadow-sm backdrop-blur-md dark:border-white/[0.08] dark:bg-[#1e1f20]/95">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendQuery(input);
                }}
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Upload document"
                >
                  <Plus className="h-5 w-5" />
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={activeDoc ? `Ask about ${activeDoc.filename}` : "Ask a question or upload a file..."}
                  className="flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 outline-none dark:text-[#e3e3e3] dark:placeholder-[#9aa0a6]"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !input.trim()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-700 disabled:opacity-30 dark:bg-[#a8c7fa] dark:text-[#062e6f] dark:hover:bg-[#d3e3fd]"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>

              {activeDoc && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/60 pt-2 dark:border-white/[0.06]">
                  {[
                    { label: "Summarize", fn: () => runQuickAction("summarize", `Summarize ${activeDoc.filename}`) },
                    { label: "Key points", fn: () => runQuickAction("key_points", `Key points in ${activeDoc.filename}`) },
                    { label: "Brief", fn: () => runQuickAction("exec_brief", `Executive brief for ${activeDoc.filename}`) },
                    { label: "Compare", fn: () => runQuickAction("compare", "Compare selected documents") },
                    { label: "Conflicts", fn: () => runQuickAction("conflicts", "Check for conflicts & risks") },
                    { label: "Add text", fn: () => setShowAddTextModal(true) },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={chip.fn}
                      className="rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {/* RIGHT PANEL: Uploaded Document Viewer */}
      <AnimatePresence>
        {showDocPanel && activeDoc && (
          <motion.aside
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.2 }}
            className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#1e1f20]/95 ${
              isFullscreenPreview ? "flex-1" : "hidden w-[440px] shrink-0 xl:flex"
            }`}
          >
            {/* Document Panel Header */}
            <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3 dark:border-white/[0.07]">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 shrink-0 text-blue-500 dark:text-[#8ab4f8]" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium">{activeDoc.filename}</div>
                  <div className="text-[10px] text-slate-500 dark:text-[#9aa0a6]">
                    {pages.length} page(s) · {activeDoc.word_count} words
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowDocSearch((v) => !v)}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Search in document"
                >
                  <Search className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setZoomScale((z) => Math.max(75, z - 10))}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="text-[10px] text-slate-500">{zoomScale}%</span>
                <button
                  onClick={() => setZoomScale((z) => Math.min(150, z + 10))}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <a href={`/api/documents/${activeDoc.id}/download`} download>
                  <button
                    className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                    title="Download file"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </a>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(fullExtractedText);
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 1500);
                  }}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Copy extracted text"
                >
                  {copiedText ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
                <button
                  onClick={() => setShowAddTextModal(true)}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Add more text"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setIsFullscreenPreview((f) => !f)}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Toggle fullscreen"
                >
                  {isFullscreenPreview ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
                <button
                  onClick={() => {
                    setIsFullscreenPreview(false);
                    setShowDocPanel(false);
                  }}
                  className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#c4c7c5] dark:hover:bg-white/[0.08]"
                  title="Close panel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {showDocSearch && (
              <div className="flex items-center gap-2 border-b border-slate-200/70 px-4 py-2 dark:border-white/[0.07]">
                <Search className="h-3.5 w-3.5 text-slate-400" />
                <input
                  value={docSearchQuery}
                  onChange={(e) => setDocSearchQuery(e.target.value)}
                  placeholder="Find in document..."
                  className="flex-1 bg-transparent text-xs outline-none"
                  autoFocus
                />
                <span className="text-[10px] text-slate-400">{searchMatches.length} matches</span>
                <button onClick={() => { setShowDocSearch(false); setDocSearchQuery(""); }}>
                  <X className="h-3.5 w-3.5 text-slate-400" />
                </button>
              </div>
            )}

            <div
              onMouseUp={handlePreviewMouseUp}
              style={{ fontSize: `${zoomScale}%` }}
              className="flex-1 space-y-4 overflow-y-auto p-4 select-text"
            >
              {pages.map((p) => (
                <div key={p.page_number} className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
                    <span>Page {p.page_number}</span>
                    {p.ocr_used && <Badge variant="warning">OCR</Badge>}
                  </div>
                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 font-sans text-xs leading-relaxed text-slate-700 dark:border-white/[0.06] dark:bg-[#131314]/80 dark:text-[#c4c7c5]">
                    <HighlightedPageText text={p.text} query={docSearchQuery} />
                  </div>
                </div>
              ))}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Text Selection Tooltip */}
      <AnimatePresence>
        {selectionMenu && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            style={{ left: selectionMenu.x, top: selectionMenu.y }}
            className="fixed z-50 flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 shadow-lg dark:border-white/[0.12] dark:bg-[#282a2c]"
          >
            <button
              onClick={() => {
                const txt = selectionMenu.text;
                setSelectionMenu(null);
                setIsFullscreenPreview(false);
                runQuickAction("ask", `Explain: "${txt.slice(0, 60)}..."`, txt);
              }}
              className="rounded-full px-2.5 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-500/10 dark:text-[#a8c7fa]"
            >
              Ask
            </button>
            <button
              onClick={() => {
                const txt = selectionMenu.text;
                setSelectionMenu(null);
                setIsFullscreenPreview(false);
                runQuickAction("summarize", "Summarize selection", txt);
              }}
              className="rounded-full px-2.5 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-white/10"
            >
              Summarize
            </button>
            <button
              onClick={() => {
                const txt = selectionMenu.text;
                setSelectionMenu(null);
                setIsFullscreenPreview(false);
                runQuickAction("explain", "Explain selection", txt);
              }}
              className="rounded-full px-2.5 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-white/10"
            >
              Explain
            </button>
            <button
              onClick={() => {
                navigator.clipboard.writeText(selectionMenu.text);
                setSelectionMenu(null);
              }}
              className="rounded-full px-2.5 py-1 text-[11px] hover:bg-slate-100 dark:hover:bg-white/10"
            >
              Copy
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Add More Text Modal */}
      <AnimatePresence>
        {showAddTextModal && activeDoc && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.96, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 8 }}
              className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-white/[0.1] dark:bg-[#1e1f20]"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-medium">Add text to {activeDoc.filename}</h3>
                  <p className="text-xs text-slate-500 dark:text-[#9aa0a6]">
                    The added text will appear in the document panel and be searchable in chat.
                  </p>
                </div>
                <button onClick={() => setShowAddTextModal(false)} className="text-slate-400 hover:text-slate-200">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <textarea
                rows={7}
                value={extraText}
                onChange={(e) => setExtraText(e.target.value)}
                placeholder="Type or paste additional text..."
                className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:border-blue-500 dark:border-white/[0.1] dark:bg-[#131314]"
              />
              <label className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-[#9aa0a6]">
                <input
                  type="checkbox"
                  checked={asNewPage}
                  onChange={(e) => setAsNewPage(e.target.checked)}
                  className="rounded border-slate-400 text-blue-500"
                />
                Add as a new page (Page {pages.length + 1})
              </label>
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setShowAddTextModal(false)}>
                  Cancel
                </Button>
                <Button onClick={handleSaveAddedText} disabled={savingText || !extraText.trim()}>
                  {savingText ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />}
                  Save
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
