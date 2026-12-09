import React, { useEffect, useState } from "react";
import { BookOpenCheck, Filter, Info, Loader2, MessageSquareText, Send } from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card } from "../components/ui";
import type { ChatMessageItem, DocumentItem } from "../types";

const EXAMPLE_PROMPTS = [
  "What is this document about?",
  "Identify all financial obligations and monetary values.",
  "What deadlines or important dates are mentioned?",
  "What risks or liabilities are mentioned?",
];

export function ChatPage({
  documents,
  onOpenWorkspace,
}: {
  documents: DocumentItem[];
  onOpenWorkspace: (id: number) => void;
}) {
  const completedDocs = documents.filter((d) => d.status === "completed");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionId, setSessionId] = useState<number | undefined>(undefined);
  const [sessions, setSessions] = useState<{ id: number; title: string }[]>([]);

  useEffect(() => {
    api.listChatSessions().then((r) => setSessions(r.sessions)).catch(() => {});
  }, []);

  const toggleDoc = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const sendQuestion = async (questionText: string) => {
    if (!questionText.trim() || loading) return;
    setMessages((prev) => [...prev, { role: "user", content: questionText }]);
    setInput("");
    setLoading(true);
    try {
      const res = await api.chat({
        question: questionText,
        document_ids: selectedIds.length > 0 ? selectedIds : undefined,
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
      api.listChatSessions().then((r) => setSessions(r.sessions)).catch(() => {});
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", content: `Error: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const loadSession = async (id: number) => {
    const res = await api.getChatSession(id);
    setSessionId(res.id);
    setMessages(res.messages);
  };

  return (
    <div className="grid h-[calc(100vh-7.5rem)] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Sidebar: Document Filter + History */}
      <Card className="flex flex-col overflow-hidden p-4 lg:col-span-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          <Filter className="h-3.5 w-3.5" />
          Filter Documents ({selectedIds.length || "All"})
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Leave unchecked to search across all processed documents.
        </p>

        <div className="mt-3 max-h-56 space-y-1.5 overflow-y-auto pr-1">
          {completedDocs.map((doc) => (
            <label
              key={doc.id}
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200/80 p-2 text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50"
            >
              <input
                type="checkbox"
                checked={selectedIds.includes(doc.id)}
                onChange={() => toggleDoc(doc.id)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span className="truncate font-medium">{doc.filename}</span>
            </label>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800">
          <span>Recent Sessions</span>
          <button
            onClick={() => {
              setSessionId(undefined);
              setMessages([]);
            }}
            className="text-indigo-400 hover:underline"
          >
            + New
          </button>
        </div>
        <div className="mt-2 flex-1 space-y-1 overflow-y-auto">
          {sessions.map((s) => (
            <button
              key={s.id}
              onClick={() => loadSession(s.id)}
              className={`w-full truncate rounded-md px-2.5 py-1.5 text-left text-xs ${
                sessionId === s.id
                  ? "bg-indigo-600/15 text-indigo-400 font-medium"
                  : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              {s.title}
            </button>
          ))}
        </div>
      </Card>

      {/* Main Chat Area */}
      <Card className="flex flex-col overflow-hidden p-4 lg:col-span-9">
        <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-indigo-400" />
            <div>
              <h2 className="text-sm font-semibold">Grounded Multi-Document RAG Chat</h2>
              <p className="text-[11px] text-slate-500">
                Hybrid FAISS + BM25 retrieval · Prompt-injection protected · Strict source citations
              </p>
            </div>
          </div>
          <Badge variant="info">{completedDocs.length} docs indexed</Badge>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-2">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <BookOpenCheck className="h-10 w-10 text-indigo-400" />
              <h3 className="mt-3 text-base font-semibold">Ask anything about your documents</h3>
              <p className="mt-1 max-w-md text-xs text-slate-500">
                Every response is strictly grounded in retrieved document passages with page numbers and relevance scores.
              </p>
              <div className="mt-5 grid max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
                {EXAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => sendQuestion(p)}
                    className="rounded-lg border border-slate-200 p-3 text-left text-xs hover:border-indigo-500/60 dark:border-slate-800"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-3xl rounded-xl p-4 text-sm ${
                    m.role === "user"
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                  }`}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>

                  {m.role === "assistant" && m.confidence_info && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800">
                      <span className="inline-flex items-center gap-1" title={m.confidence_info.explanation}>
                        <Info className="h-3 w-3 text-indigo-400" />
                        Top Retrieval Score: <b>{m.confidence_info.top_retrieval_score ?? 0}</b>
                      </span>
                      <span>·</span>
                      <span>Engine: {m.model_used}</span>
                    </div>
                  )}

                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-3 space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Source Citations
                      </div>
                      {m.citations.map((cit) => (
                        <div
                          key={cit.citation_id}
                          onClick={() => onOpenWorkspace(cit.document_id)}
                          className="cursor-pointer rounded-lg border border-slate-200 bg-white p-2.5 text-xs hover:border-indigo-500/50 dark:border-slate-800 dark:bg-slate-950/60"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-indigo-400">
                              [{cit.citation_id}] {cit.filename} — Page {cit.page_number}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              Hybrid: {cit.relevance_score} (Dense {cit.dense_score} / BM25 {cit.bm25_score})
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">"{cit.excerpt}"</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Retrieving passages & verifying citations...
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuestion(input);
          }}
          className="mt-3 flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-800"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question grounded in your uploaded documents..."
            className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/80"
          />
          <Button type="submit" disabled={loading || !input.trim()}>
            <Send className="h-4 w-4" />
            Ask
          </Button>
        </form>
      </Card>
    </div>
  );
}
