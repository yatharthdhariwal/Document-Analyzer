import React from "react";
import {
  Activity,
  ArrowRight,
  BarChart3,
  FileCheck2,
  FileSearch,
  GitCompare,
  MessageSquareText,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { Badge, Button, Card, formatBytes } from "../components/ui";
import type { AnalyticsData, DocumentItem, PageId } from "../types";

export function DashboardPage({
  documents,
  analytics,
  onNavigate,
  onOpenWorkspace,
}: {
  documents: DocumentItem[];
  analytics: AnalyticsData | null;
  onNavigate: (page: PageId) => void;
  onOpenWorkspace: (docId: number) => void;
}) {
  const recent = documents.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-600/15 via-slate-900/80 to-violet-600/15 p-6 dark:text-white">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-400">
              <Sparkles className="h-3.5 w-3.5" />
              Enterprise Document Intelligence Platform
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Welcome to DocuIntel
            </h1>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Ingest digital & scanned PDFs, Office suites, spreadsheets, and images. Extract structured entities,
              query with citation-grounded RAG, compare contracts, and export audit-ready reports.
            </p>
          </div>
          <div className="flex shrink-0 gap-3">
            <Button onClick={() => onNavigate("upload")}>
              <UploadCloud className="h-4 w-4" />
              Upload Documents
            </Button>
            <Button variant="secondary" onClick={() => onNavigate("chat")}>
              <MessageSquareText className="h-4 w-4" />
              AI Chat
            </Button>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">Total Documents</span>
            <FileCheck2 className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold">{analytics?.total_documents ?? documents.length}</div>
          <p className="mt-1 text-xs text-slate-500">
            {analytics?.completed_documents ?? 0} processed · {analytics?.total_pages ?? 0} total pages
          </p>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">Extracted Entities</span>
            <FileSearch className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold">{analytics?.total_entities ?? 0}</div>
          <p className="mt-1 text-xs text-slate-500">People, orgs, dates, money & obligations</p>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">Words Indexed</span>
            <Activity className="h-4 w-4 text-violet-500" />
          </div>
          <div className="mt-2 text-2xl font-bold">
            {(analytics?.total_words ?? 0).toLocaleString()}
          </div>
          <p className="mt-1 text-xs text-slate-500">Semantic FAISS + BM25 hybrid index</p>
        </Card>
        <Card>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">Avg Latency</span>
            <BarChart3 className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold">
            {analytics?.avg_processing_time_ms ? `${Math.round(analytics.avg_processing_time_ms)} ms` : "—"}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Avg classifier confidence:{" "}
            {analytics?.avg_classification_confidence
              ? `${Math.round(analytics.avg_classification_confidence * 100)}%`
              : "—"}
          </p>
        </Card>
      </div>

      {/* Quick Access AI Tools */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="cursor-pointer transition hover:border-indigo-500/40" >
          <button onClick={() => onNavigate("chat")} className="w-full text-left">
            <div className="flex items-center justify-between">
              <MessageSquareText className="h-5 w-5 text-indigo-400" />
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </div>
            <h3 className="mt-3 font-semibold">Citation-Grounded RAG Chat</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ask natural language questions across multiple documents with exact page citations.
            </p>
          </button>
        </Card>
        <Card className="cursor-pointer transition hover:border-indigo-500/40">
          <button onClick={() => onNavigate("compare")} className="w-full text-left">
            <div className="flex items-center justify-between">
              <GitCompare className="h-5 w-5 text-emerald-400" />
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </div>
            <h3 className="mt-3 font-semibold">Document Comparison Engine</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Diff two contracts or reports for missing sections, financial shifts, and contradictions.
            </p>
          </button>
        </Card>
        <Card className="cursor-pointer transition hover:border-indigo-500/40">
          <button onClick={() => onNavigate("entities")} className="w-full text-left">
            <div className="flex items-center justify-between">
              <FileSearch className="h-5 w-5 text-violet-400" />
              <ArrowRight className="h-4 w-4 text-slate-400" />
            </div>
            <h3 className="mt-3 font-semibold">Structured Entity Extraction</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Browse extracted dates, deadlines, monetary amounts, and obligations; export JSON/CSV.
            </p>
          </button>
        </Card>
      </div>

      {/* Recently Processed Documents */}
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Recently Processed Documents</h2>
            <p className="text-xs text-slate-500">Click any document to open the 3-panel Analysis Workspace</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onNavigate("library")}>
            View All <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        {recent.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
            <UploadCloud className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-medium">No documents uploaded yet</p>
            <p className="mt-1 text-xs text-slate-500">Upload PDFs, DOCX, spreadsheets, or images to begin.</p>
            <Button className="mt-4" size="sm" onClick={() => onNavigate("upload")}>
              Upload First Document
            </Button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {recent.map((doc) => (
              <div
                key={doc.id}
                onClick={() => onOpenWorkspace(doc.id)}
                className="flex cursor-pointer items-center justify-between py-3 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50 transition"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-sm">{doc.filename}</span>
                    <Badge variant="info">{doc.file_type.toUpperCase()}</Badge>
                    {doc.ocr_used && <Badge variant="warning">OCR</Badge>}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {doc.category} · {doc.page_count} pages · {doc.word_count.toLocaleString()} words ·{" "}
                    {formatBytes(doc.file_size)}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge
                    variant={
                      doc.status === "completed"
                        ? "success"
                        : doc.status === "failed"
                        ? "danger"
                        : "warning"
                    }
                  >
                    {doc.status === "processing" ? `${doc.progress}%` : doc.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
