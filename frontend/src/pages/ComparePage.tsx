import React, { useState } from "react";
import { AlertTriangle, GitCompare, Loader2, ShieldAlert } from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card } from "../components/ui";
import type { ComparisonResult, DocumentItem } from "../types";

export function ComparePage({ documents }: { documents: DocumentItem[] }) {
  const completed = documents.filter((d) => d.status === "completed");
  const [docA, setDocA] = useState<number>(completed[0]?.id || 0);
  const [docB, setDocB] = useState<number>(completed[1]?.id || 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ComparisonResult | null>(null);

  const handleCompare = async () => {
    if (!docA || !docB) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.compare(docA, docB);
      setResult(res);
    } catch (err: any) {
      setError(err.message || "Comparison failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Document Comparison Engine</h1>
        <p className="text-xs text-slate-500">
          Compare two documents across semantic similarity, missing sections, financial & date shifts, clauses, and potential contradictions.
        </p>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-5 md:items-end">
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-500">Document A (Baseline)</label>
            <select
              value={docA}
              onChange={(e) => setDocA(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value={0}>Select Document A...</option>
              {completed.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-500">Document B (Comparison)</label>
            <select
              value={docB}
              onChange={(e) => setDocB(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value={0}>Select Document B...</option>
              {completed.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
          </div>
          <Button onClick={handleCompare} disabled={loading || !docA || !docB || docA === docB}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <GitCompare className="h-4 w-4" />}
            Compare
          </Button>
        </div>
        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
      </Card>

      {result && (
        <div className="space-y-4">
          {/* Disclaimer & Similarity Scores */}
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-300">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{result.legal_disclaimer}</span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <span className="text-xs uppercase text-slate-500">Semantic Embedding Similarity</span>
              <div className="mt-1 text-2xl font-bold text-indigo-400">
                {(result.semantic_similarity * 100).toFixed(1)}%
              </div>
            </Card>
            <Card>
              <span className="text-xs uppercase text-slate-500">Lexical TF-IDF Similarity</span>
              <div className="mt-1 text-2xl font-bold text-emerald-400">
                {(result.lexical_similarity * 100).toFixed(1)}%
              </div>
            </Card>
          </div>

          {/* Contradictions */}
          {result.potential_contradictions.length > 0 && (
            <Card>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-rose-400">
                <AlertTriangle className="h-4 w-4" />
                Potential Contradictions & Numeric Shifts ({result.potential_contradictions.length})
              </h3>
              <div className="space-y-2.5">
                {result.potential_contradictions.map((c, idx) => (
                  <div key={idx} className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-xs">
                    <Badge variant="danger">{c.reason}</Badge>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      <div className="rounded bg-slate-900/50 p-2">
                        <span className="font-semibold text-slate-400">Doc A: </span>
                        {c.doc_a_statement}
                      </div>
                      <div className="rounded bg-slate-900/50 p-2">
                        <span className="font-semibold text-slate-400">Doc B: </span>
                        {c.doc_b_statement}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Structured Diffs Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Section Differences</h3>
              <div className="space-y-2 text-xs">
                <div>
                  <span className="font-medium text-rose-400">Missing in Doc B:</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {result.sections.missing_in_doc_b.length
                      ? result.sections.missing_in_doc_b.map((s) => <Badge key={s} variant="danger">{s}</Badge>)
                      : <span className="text-slate-500">None</span>}
                  </div>
                </div>
                <div>
                  <span className="font-medium text-emerald-400">Added in Doc B:</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {result.sections.added_in_doc_b.length
                      ? result.sections.added_in_doc_b.map((s) => <Badge key={s} variant="success">{s}</Badge>)
                      : <span className="text-slate-500">None</span>}
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <h3 className="mb-2 text-sm font-semibold">Financial & Date Shifts</h3>
              <div className="space-y-2 text-xs">
                <div>
                  <span className="font-medium text-slate-400">Money Only in A:</span>{" "}
                  {result.financial_values.only_in_doc_a.join(", ") || "None"}
                </div>
                <div>
                  <span className="font-medium text-slate-400">Money Only in B:</span>{" "}
                  {result.financial_values.only_in_doc_b.join(", ") || "None"}
                </div>
                <div>
                  <span className="font-medium text-slate-400">Dates Only in A:</span>{" "}
                  {result.dates_and_deadlines.only_in_doc_a.join(", ") || "None"}
                </div>
                <div>
                  <span className="font-medium text-slate-400">Dates Only in B:</span>{" "}
                  {result.dates_and_deadlines.only_in_doc_b.join(", ") || "None"}
                </div>
              </div>
            </Card>
          </div>

          {/* Content Diff Highlights */}
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Content Diff Highlights</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div className="space-y-1.5">
                <div className="font-semibold text-rose-400">Removed / Changed in {result.doc_a.filename}</div>
                {result.content_diff.removed_or_changed_from_doc_a.map((s, i) => (
                  <div key={i} className="rounded bg-rose-500/10 p-2 text-rose-200">
                    - {s}
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-emerald-400">Added / Changed in {result.doc_b.filename}</div>
                {result.content_diff.added_or_changed_in_doc_b.map((s, i) => (
                  <div key={i} className="rounded bg-emerald-500/10 p-2 text-emerald-200">
                    + {s}
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
