import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Card } from "../components/ui";
import type { AnalyticsData } from "../types";

const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4", "#f43f5e"];

export function AnalyticsPage({ analytics }: { analytics: AnalyticsData | null }) {
  if (!analytics) {
    return <Card className="p-8 text-center text-sm text-slate-500">Loading analytics...</Card>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">Document Analytics</h1>
        <p className="text-xs text-slate-500">
          Real-time metrics computed from processed documents, entities, OCR outputs, and ML classifiers.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Card>
          <span className="text-xs text-slate-500">Processed Docs</span>
          <div className="mt-1 text-2xl font-bold">{analytics.completed_documents}</div>
        </Card>
        <Card>
          <span className="text-xs text-slate-500">Total Pages</span>
          <div className="mt-1 text-2xl font-bold">{analytics.total_pages}</div>
        </Card>
        <Card>
          <span className="text-xs text-slate-500">Total Words</span>
          <div className="mt-1 text-2xl font-bold">{analytics.total_words.toLocaleString()}</div>
        </Card>
        <Card>
          <span className="text-xs text-slate-500">Avg Latency</span>
          <div className="mt-1 text-2xl font-bold">{Math.round(analytics.avg_processing_time_ms)} ms</div>
        </Card>
        <Card>
          <span className="text-xs text-slate-500">Avg OCR Conf</span>
          <div className="mt-1 text-2xl font-bold">
            {analytics.avg_ocr_confidence !== null ? `${Math.round(analytics.avg_ocr_confidence * 100)}%` : "N/A"}
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="mb-4 text-sm font-semibold">Document Categories</h3>
          {analytics.categories.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No data yet</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={analytics.categories} dataKey="count" nameKey="name" cx="50%" cy="50%" outerRadius={85} label>
                    {analytics.categories.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card>
          <h3 className="mb-4 text-sm font-semibold">Extracted Entity Distribution</h3>
          {analytics.entity_distribution.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No entities extracted yet</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.entity_distribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.3} />
                  <XAxis dataKey="type" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <h3 className="mb-3 text-sm font-semibold">Most Frequent Keywords</h3>
        <div className="flex flex-wrap gap-2">
          {analytics.top_keywords.map((k) => (
            <Badge key={k.term} variant="info">
              {k.term} ({k.count})
            </Badge>
          ))}
        </div>
      </Card>

      <Card className="overflow-x-auto p-0">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold dark:border-slate-800">
          Document-Level Statistics
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 uppercase dark:bg-slate-900/50">
            <tr>
              <th className="px-4 py-2.5">Filename</th>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5">Pages</th>
              <th className="px-4 py-2.5">Words</th>
              <th className="px-4 py-2.5">Latency</th>
              <th className="px-4 py-2.5">OCR</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {analytics.document_stats.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5 font-medium">{s.filename}</td>
                <td className="px-4 py-2.5">{s.category}</td>
                <td className="px-4 py-2.5">{s.pages}</td>
                <td className="px-4 py-2.5">{s.words.toLocaleString()}</td>
                <td className="px-4 py-2.5">{Math.round(s.processing_time_ms)} ms</td>
                <td className="px-4 py-2.5">{s.ocr_used ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
