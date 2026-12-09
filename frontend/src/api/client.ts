import type {
  AnalyticsData,
  ComparisonResult,
  DocumentItem,
  DocumentPage,
  EntityItem,
  GeneratedReportItem,
} from "../types";

const API_BASE = "/api";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail?.message || err.detail || msg;
    } catch {
      // ignore
    }
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<Record<string, unknown>>("/health"),
  getSettings: () => request<Record<string, unknown>>("/settings"),
  updateSettings: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>("/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  uploadDocuments: async (files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    return request<{ documents: DocumentItem[]; errors: { filename: string; error: string }[] }>(
      "/documents/upload",
      { method: "POST", body: fd }
    );
  },

  listDocuments: (params?: { category?: string; search?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.category && params.category !== "All") sp.set("category", params.category);
    if (params?.search) sp.set("search", params.search);
    if (params?.status && params.status !== "All") sp.set("status", params.status);
    const qs = sp.toString();
    return request<{ documents: DocumentItem[]; total: number }>(`/documents${qs ? `?${qs}` : ""}`);
  },

  getDocument: (id: number) => request<DocumentItem>(`/documents/${id}`),
  getDocumentPages: (id: number) =>
    request<{ document_id: number; filename: string; pages: DocumentPage[] }>(`/documents/${id}/pages`),
  appendText: (id: number, text: string, as_new_page = false) =>
    request<{ document: DocumentItem; pages: DocumentPage[] }>(`/documents/${id}/append-text`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, as_new_page }),
    }),
  summarizeDocument: (id: number) =>
    request<{ document_id: number; summary: string; summary_method: string; category: string }>(
      `/documents/${id}/summarize`,
      { method: "POST" }
    ),
  searchDocument: (id: number, q: string) =>
    request<{
      document_id: number;
      query: string;
      total_matches: number;
      matches: { match_index: number; page_number: number; char_offset: number; snippet: string }[];
    }>(`/documents/${id}/search?q=${encodeURIComponent(q)}`),
  aiAction: (payload: {
    action: "summarize" | "compare" | "key_points" | "exec_brief" | "conflicts" | "explain" | "ask";
    document_ids?: number[];
    selected_text?: string;
    question?: string;
  }) =>
    request<{ action: string; content?: string; comparison?: ComparisonResult; citations?: any[]; method?: string }>(
      "/ai/action",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    ),
  deleteChatSession: (id: number) =>
    request<{ deleted: boolean }>(`/chat/sessions/${id}`, { method: "DELETE" }),
  deleteDocument: (id: number) => request<{ deleted: boolean }>(`/documents/${id}`, { method: "DELETE" }),

  listEntities: (params?: { document_id?: number; entity_type?: string; search?: string }) => {
    const sp = new URLSearchParams();
    if (params?.document_id) sp.set("document_id", String(params.document_id));
    if (params?.entity_type && params.entity_type !== "All") sp.set("entity_type", params.entity_type);
    if (params?.search) sp.set("search", params.search);
    const qs = sp.toString();
    return request<{ entities: EntityItem[]; total: number }>(`/entities${qs ? `?${qs}` : ""}`);
  },

  chat: (payload: { question: string; document_ids?: number[]; session_id?: number; top_k?: number }) =>
    request<{
      session_id: number;
      answer: string;
      citations: any[];
      confidence_info: any;
      model_used: string;
      grounded: boolean;
    }>("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  listChatSessions: () =>
    request<{ sessions: { id: number; title: string; document_ids: number[]; created_at: string }[] }>(
      "/chat/sessions"
    ),

  getChatSession: (id: number) =>
    request<{ id: number; title: string; document_ids: number[]; messages: any[] }>(`/chat/sessions/${id}`),

  compare: (doc_a_id: number, doc_b_id: number) =>
    request<ComparisonResult>("/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doc_a_id, doc_b_id }),
    }),

  analytics: () => request<AnalyticsData>("/analytics"),

  generateReport: (document_id: number, format: "pdf" | "docx") =>
    request<GeneratedReportItem>("/reports/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document_id, format }),
    }),

  listReports: () => request<{ reports: GeneratedReportItem[] }>("/reports"),
};
