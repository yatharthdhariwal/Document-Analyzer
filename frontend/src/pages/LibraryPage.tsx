import React, { useState } from "react";
import { Eye, Search, Trash2, UploadCloud } from "lucide-react";
import { Badge, Button, Card, formatBytes } from "../components/ui";
import type { DocumentItem, PageId } from "../types";

export function LibraryPage({
  documents,
  onOpenWorkspace,
  onDelete,
  onNavigate,
}: {
  documents: DocumentItem[];
  onOpenWorkspace: (id: number) => void;
  onDelete: (id: number) => Promise<void>;
  onNavigate: (page: PageId) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const categories = ["All", ...Array.from(new Set(documents.map((d) => d.category).filter(Boolean)))];

  const filtered = documents.filter((d) => {
    if (category !== "All" && d.category !== category) return false;
    if (statusFilter !== "All" && d.status !== statusFilter) return false;
    if (search && !d.filename.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold">Document Library</h1>
          <p className="text-xs text-slate-500">{documents.length} documents stored securely</p>
        </div>
        <Button onClick={() => onNavigate("upload")}>
          <UploadCloud className="h-4 w-4" />
          Upload Documents
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents by filename..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/70"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="All">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
            <tr>
              <th className="px-4 py-3">Document</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Pages / Words</th>
              <th className="px-4 py-3">Size</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  No matching documents found.
                </td>
              </tr>
            ) : (
              filtered.map((doc) => (
                <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-medium">{doc.filename}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <Badge variant="info">{doc.file_type.toUpperCase()}</Badge>
                      {doc.ocr_used && (
                        <Badge variant="warning">
                          OCR {doc.ocr_confidence ? `${Math.round(doc.ocr_confidence * 100)}%` : ""}
                        </Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-xs font-medium">{doc.category}</div>
                    <div className="text-xs text-slate-500">
                      {doc.category_confidence ? `${Math.round(doc.category_confidence * 100)}% conf` : ""}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {doc.page_count} pp · {doc.word_count.toLocaleString()} w
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">{formatBytes(doc.file_size)}</td>
                  <td className="px-4 py-3">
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
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => onOpenWorkspace(doc.id)}>
                        <Eye className="h-3.5 w-3.5" />
                        Analyze
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onDelete(doc.id)}
                        title="Delete document"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
