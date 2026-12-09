import React, { useEffect, useState } from "react";
import { Download, FileCheck, Loader2 } from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card } from "../components/ui";
import type { DocumentItem, GeneratedReportItem } from "../types";

export function ReportsPage({ documents }: { documents: DocumentItem[] }) {
  const completed = documents.filter((d) => d.status === "completed");
  const [docId, setDocId] = useState<number>(completed[0]?.id || 0);
  const [format, setFormat] = useState<"pdf" | "docx">("pdf");
  const [generating, setGenerating] = useState(false);
  const [reports, setReports] = useState<GeneratedReportItem[]>([]);

  const loadReports = () => {
    api.listReports().then((res) => setReports(res.reports)).catch(() => {});
  };

  useEffect(() => {
    loadReports();
  }, []);

  const handleGenerate = async () => {
    if (!docId) return;
    setGenerating(true);
    try {
      await api.generateReport(docId, format);
      loadReports();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Generated AI Reports</h1>
        <p className="text-xs text-slate-500">
          Export executive summaries, extracted entities, key dates, financials, risk indicators, and source references in PDF or DOCX.
        </p>
      </div>

      <Card>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4 md:items-end">
          <div className="md:col-span-2">
            <label className="text-xs font-medium text-slate-500">Select Document</label>
            <select
              value={docId}
              onChange={(e) => setDocId(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value={0}>Select a processed document...</option>
              {completed.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename} ({d.category})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-slate-500">Export Format</label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as "pdf" | "docx")}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="pdf">PDF Report (.pdf)</option>
              <option value="docx">Word Document (.docx)</option>
            </select>
          </div>
          <Button onClick={handleGenerate} disabled={generating || !docId}>
            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck className="h-4 w-4" />}
            Generate Report
          </Button>
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
          Report History ({reports.length})
        </div>
        {reports.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-500">No reports generated yet.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {reports.map((rep) => (
              <div key={rep.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {rep.title}
                    <Badge variant="info">{rep.format.toUpperCase()}</Badge>
                  </div>
                  <div className="text-xs text-slate-500">
                    Created {new Date(rep.created_at).toLocaleString()}
                  </div>
                </div>
                <a href={rep.download_url} download>
                  <Button size="sm" variant="secondary">
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </Button>
                </a>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
