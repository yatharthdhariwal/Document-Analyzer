import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  FileText,
  ListTree,
  MessageSquare,
  Send,
  ShieldAlert,
  Sparkles,
  Table as TableIcon,
} from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card } from "../components/ui";
import type { ChatMessageItem, DocumentItem, DocumentPage, EntityItem } from "../types";

function HighlightedText({ text, highlight }: { text: string; highlight: string }) {
  if (!highlight.trim()) return <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{text}</pre>;
  const safe = highlight.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${safe})`, "gi"));
  return (
    <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">
      {parts.map((part, i) =>
        part.toLowerCase() === highlight.toLowerCase() ? (
          <mark key={i} className="rounded bg-amber-400/40 px-0.5 text-slate-900 dark:text-amber-200">
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </pre>
  );
}

export function WorkspacePage({
  documents,
  selectedDocId,
  onSelectDoc,
}: {
  documents: DocumentItem[];
  selectedDocId: number | null;
  onSelectDoc: (id: number) => void;
}) {
  const completedDocs = useMemo(() => documents.filter((d) => d.status === "completed"), [documents]);
  const activeDocId = selectedDocId || completedDocs[0]?.id || null;
  const activeDoc = documents.find((d) => d.id === activeDocId) || null;

  const [pages, setPages] = useState<DocumentPage[]>([]);
  const [entities, setEntities] = useState<EntityItem[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [highlightTerm, setHighlightTerm] = useState("");
  const [rightTab, setRightTab] = useState<"insights" | "entities" | "clauses" | "chat">("insights");

  // Inline chat state
  const [chatInput, setChatInput] = useState("");
  const [chatMsgs, setChatMsgs] = useState<ChatMessageItem[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    if (!activeDocId) return;
    setCurrentPage(1);
    setHighlightTerm("");
    setChatMsgs([]);
    api.getDocumentPages(activeDocId).then((res) => setPages(res.pages)).catch(() => setPages([]));
    api.listEntities({ document_id: activeDocId }).then((res) => setEntities(res.entities)).catch(() => setEntities([]));
  }, [activeDocId]);

  const pageObj = pages.find((p) => p.page_number === currentPage) || pages[0];

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeDocId) return;
    const q = chatInput.trim();
    setChatInput("");
    setChatMsgs((prev) => [...prev, { role: "user", content: q }]);
    setChatLoading(true);
    try {
      const res = await api.chat({ question: q, document_ids: [activeDocId], top_k: 4 });
      setChatMsgs((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.answer,
          citations: res.citations,
          confidence_info: res.confidence_info,
          model_used: res.model_used,
        },
      ]);
    } catch (err: any) {
      setChatMsgs((prev) => [...prev, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setChatLoading(false);
    }
  };

  if (!activeDoc) {
    return (
      <Card className="p-10 text-center">
        <FileText className="mx-auto h-10 w-10 text-slate-400" />
        <h2 className="mt-3 text-base font-semibold">No Processed Document Selected</h2>
        <p className="mt-1 text-xs text-slate-500">Upload and process a document to inspect it in the 3-panel workspace.</p>
      </Card>
    );
  }

  return (
    <div className="grid h-[calc(100vh-7.5rem)] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* LEFT PANEL: Document Navigation, Pages, Structure */}
      <Card className="flex flex-col overflow-hidden p-3 lg:col-span-3">
        <div className="mb-3">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Document
          </label>
          <select
            value={activeDoc.id}
            onChange={(e) => onSelectDoc(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
          >
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.filename} ({d.status})
              </option>
            ))}
          </select>
        </div>

        <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
          <span className="font-semibold uppercase tracking-wider">Pages ({pages.length})</span>
          {activeDoc.ocr_used && <Badge variant="warning">OCR</Badge>}
        </div>

        <div className="flex flex-wrap gap-1.5 pb-3 border-b border-slate-200 dark:border-slate-800">
          {pages.map((p) => (
            <button
              key={p.page_number}
              onClick={() => setCurrentPage(p.page_number)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                currentPage === p.page_number
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              P{p.page_number}
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <ListTree className="h-3.5 w-3.5" />
          Detected Structure
        </div>
        <div className="mt-2 flex-1 space-y-1 overflow-y-auto pr-1">
          {activeDoc.structure.length === 0 ? (
            <p className="text-xs text-slate-500">No explicit section headings detected.</p>
          ) : (
            activeDoc.structure.map((sec, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setCurrentPage(sec.page_number);
                  setHighlightTerm(sec.title);
                }}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <span className="truncate">{sec.title}</span>
                <span className="ml-2 shrink-0 text-[10px] text-slate-400">p.{sec.page_number}</span>
              </button>
            ))
          )}
        </div>
      </Card>

      {/* CENTER PANEL: Document Preview with Highlighted Passages */}
      <Card className="flex flex-col overflow-hidden p-4 lg:col-span-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold">{activeDoc.filename}</h2>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
              <span>Page {pageObj?.page_number ?? 1}</span>
              <span>·</span>
              <span>{activeDoc.category}</span>
              {pageObj?.ocr_used && (
                <Badge variant="warning">
                  OCR {pageObj.ocr_confidence ? `${Math.round(pageObj.ocr_confidence * 100)}% conf` : ""}
                </Badge>
              )}
            </div>
          </div>
          {highlightTerm && (
            <Button size="sm" variant="ghost" onClick={() => setHighlightTerm("")}>
              Clear Highlight
            </Button>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-2">
          {pageObj ? (
            <>
              <div className="rounded-lg bg-slate-50 p-4 text-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
                <HighlightedText text={pageObj.text || "No text extracted on this page."} highlight={highlightTerm} />
              </div>

              {pageObj.tables && pageObj.tables.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-400">
                    <TableIcon className="h-3.5 w-3.5" />
                    Extracted Tables ({pageObj.tables.length})
                  </div>
                  {pageObj.tables.map((tbl, tIdx) => (
                    <div key={tIdx} className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-xs">
                        <tbody>
                          {tbl.slice(0, 20).map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className={rIdx === 0 ? "bg-slate-100 font-semibold dark:bg-slate-800" : "border-t border-slate-200 dark:border-slate-800"}
                            >
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-2.5 py-1.5">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-500">Loading page content...</p>
          )}
        </div>
      </Card>

      {/* RIGHT PANEL: AI Insights, Entities, Clauses/Risks, Document Chat */}
      <Card className="flex flex-col overflow-hidden p-3 lg:col-span-4">
        <div className="mb-3 grid grid-cols-4 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          {[
            { id: "insights", label: "Summary", icon: Sparkles },
            { id: "entities", label: `Entities (${entities.length})`, icon: BookOpen },
            { id: "clauses", label: "Risks", icon: ShieldAlert },
            { id: "chat", label: "Chat", icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setRightTab(tab.id as any)}
                className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-medium transition ${
                  rightTab === tab.id
                    ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400"
                    : "text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                <Icon className="h-3 w-3" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto pr-1">
          {rightTab === "insights" && (
            <div className="space-y-4 text-xs">
              <div>
                <div className="mb-1 flex items-center justify-between font-semibold text-slate-400 uppercase">
                  <span>Executive Summary</span>
                  <Badge>{activeDoc.summary_method || "NLP"}</Badge>
                </div>
                <p className="leading-relaxed text-slate-700 dark:text-slate-300">
                  {activeDoc.summary || "No summary generated."}
                </p>
              </div>

              {activeDoc.key_findings.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-semibold uppercase text-slate-400">Key Findings</h4>
                  <ul className="space-y-1.5">
                    {activeDoc.key_findings.map((kf, i) => (
                      <li
                        key={i}
                        onClick={() => setHighlightTerm(kf.slice(0, 35))}
                        className="cursor-pointer rounded-md bg-slate-50 p-2 hover:bg-indigo-500/10 dark:bg-slate-800/50"
                      >
                        {kf}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeDoc.keywords.length > 0 && (
                <div>
                  <h4 className="mb-1.5 font-semibold uppercase text-slate-400">Top Keywords</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {activeDoc.keywords.map((kw) => (
                      <button
                        key={kw.term}
                        onClick={() => setHighlightTerm(kw.term)}
                        className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] hover:border-indigo-500 dark:border-slate-700"
                      >
                        {kw.term}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {rightTab === "entities" && (
            <div className="space-y-2">
              {entities.length === 0 ? (
                <p className="text-xs text-slate-500">No structured entities extracted.</p>
              ) : (
                entities.map((ent) => (
                  <div
                    key={ent.id}
                    onClick={() => {
                      setCurrentPage(ent.page_number);
                      setHighlightTerm(ent.value);
                    }}
                    className="cursor-pointer rounded-lg border border-slate-200 p-2.5 text-xs hover:border-indigo-500/50 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between">
                      <Badge variant="info">{ent.entity_type}</Badge>
                      <span className="text-[10px] text-slate-400">
                        p.{ent.page_number} · {Math.round(ent.confidence * 100)}%
                      </span>
                    </div>
                    <div className="mt-1 font-medium">{ent.value}</div>
                    {ent.source_excerpt && (
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{ent.source_excerpt}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {rightTab === "clauses" && (
            <div className="space-y-3 text-xs">
              <div>
                <h4 className="mb-1.5 font-semibold uppercase text-slate-400">
                  Risk Indicators ({activeDoc.risks.length})
                </h4>
                {activeDoc.risks.length === 0 ? (
                  <p className="text-slate-500">No explicit risk indicators detected.</p>
                ) : (
                  <div className="space-y-2">
                    {activeDoc.risks.map((r, i) => (
                      <div
                        key={i}
                        onClick={() => {
                          setCurrentPage(r.page_number);
                          setHighlightTerm(r.excerpt.slice(0, 30));
                        }}
                        className="cursor-pointer rounded-lg border border-rose-500/20 bg-rose-500/5 p-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1 font-semibold text-rose-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {r.risk_type}
                          </span>
                          <Badge variant="danger">{r.severity}</Badge>
                        </div>
                        <p className="mt-1 text-slate-400">{r.excerpt}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-1.5 font-semibold uppercase text-slate-400">
                  Important Clauses ({activeDoc.clauses.length})
                </h4>
                <div className="space-y-2">
                  {activeDoc.clauses.map((c, i) => (
                    <div
                      key={i}
                      onClick={() => {
                        setCurrentPage(c.page_number);
                        setHighlightTerm(c.excerpt.slice(0, 30));
                      }}
                      className="cursor-pointer rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{c.clause_type}</span>
                        <span className="text-[10px] text-slate-400">p.{c.page_number}</span>
                      </div>
                      <p className="mt-1 text-slate-500">{c.excerpt}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {rightTab === "chat" && (
            <div className="flex h-full flex-col justify-between">
              <div className="flex-1 space-y-2.5 overflow-y-auto pb-2">
                {chatMsgs.length === 0 && (
                  <p className="text-xs text-slate-500">
                    Ask a question about <b>{activeDoc.filename}</b>. Answers are grounded with page citations.
                  </p>
                )}
                {chatMsgs.map((m, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg p-2.5 text-xs ${
                      m.role === "user"
                        ? "ml-6 bg-indigo-600 text-white"
                        : "mr-4 border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60"
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{m.content}</div>
                    {m.citations && m.citations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {m.citations.map((cit) => (
                          <button
                            key={cit.citation_id}
                            onClick={() => {
                              setCurrentPage(cit.page_number);
                              setHighlightTerm(cit.excerpt.slice(0, 35));
                            }}
                            className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-400 hover:bg-indigo-500/25"
                          >
                            Page {cit.page_number} ({Math.round(cit.relevance_score * 100)}%)
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <form onSubmit={handleAsk} className="mt-2 flex gap-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about this document..."
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none dark:border-slate-700 dark:bg-slate-800"
                />
                <Button type="submit" size="sm" disabled={chatLoading}>
                  <Send className="h-3.5 w-3.5" />
                </Button>
              </form>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
