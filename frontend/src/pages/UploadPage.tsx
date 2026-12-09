import React, { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileText, Loader2, UploadCloud, X } from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card, formatBytes } from "../components/ui";
import type { DocumentItem } from "../types";

const SUPPORTED = ["PDF (Digital & Scanned)", "DOCX", "TXT", "CSV", "XLSX", "PPTX", "PNG / JPG"];

export function UploadPage({
  onUploadComplete,
  onOpenWorkspace,
}: {
  onUploadComplete: () => Promise<void>;
  onOpenWorkspace: (id: number) => void;
}) {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<DocumentItem[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    setError(null);
    const list = Array.from(files);
    setSelectedFiles((prev) => [...prev, ...list]);
  };

  const removeFile = (idx: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleUpload = async () => {
    if (selectedFiles.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadDocuments(selectedFiles);
      setUploadedDocs(res.documents);
      if (res.errors?.length) {
        setError(res.errors.map((e) => `${e.filename}: ${e.error}`).join(" | "));
      }
      setSelectedFiles([]);

      // Poll status until all uploaded docs finish processing
      const ids = res.documents.map((d) => d.id);
      if (ids.length > 0) {
        const poll = setInterval(async () => {
          try {
            const updated = await Promise.all(ids.map((id) => api.getDocument(id)));
            setUploadedDocs(updated);
            if (updated.every((d) => d.status === "completed" || d.status === "failed")) {
              clearInterval(poll);
              await onUploadComplete();
            }
          } catch {
            clearInterval(poll);
          }
        }, 1200);
      }
    } catch (err: any) {
      setError(err.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold">Upload Documents</h1>
        <p className="text-xs text-slate-500">
          Automatic file-signature validation, scanned PDF OCR routing, table preservation, and FAISS indexing.
        </p>
      </div>

      {/* Dropzone */}
      <Card
        className={`border-2 border-dashed p-10 text-center transition ${
          dragging
            ? "border-indigo-500 bg-indigo-500/10"
            : "border-slate-300 dark:border-slate-700 hover:border-indigo-500/60"
        }`}
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            addFiles(e.dataTransfer.files);
          }}
        >
          <UploadCloud className="mx-auto h-10 w-10 text-indigo-400" />
          <h3 className="mt-3 text-base font-semibold">Drag & drop documents here</h3>
          <p className="mt-1 text-xs text-slate-500">
            or click to browse from your computer (multiple files supported, max 50 MB each)
          </p>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            accept=".pdf,.docx,.txt,.csv,.xlsx,.pptx,.png,.jpg,.jpeg"
            onChange={(e) => addFiles(e.target.files)}
          />
          <Button className="mt-4" variant="secondary" onClick={() => inputRef.current?.click()}>
            Browse Files
          </Button>
          <div className="mt-5 flex flex-wrap justify-center gap-1.5">
            {SUPPORTED.map((fmt) => (
              <Badge key={fmt}>{fmt}</Badge>
            ))}
          </div>
        </div>
      </Card>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Selected Queue */}
      {selectedFiles.length > 0 && (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Ready to Upload ({selectedFiles.length})</h3>
            <Button onClick={handleUpload} disabled={uploading}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
              {uploading ? "Uploading..." : "Start Ingestion Pipeline"}
            </Button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {selectedFiles.map((f, i) => (
              <div key={`${f.name}-${i}`} className="flex items-center justify-between py-2 text-sm">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-indigo-400" />
                  <span>{f.name}</span>
                  <span className="text-xs text-slate-500">({formatBytes(f.size)})</span>
                </div>
                <button onClick={() => removeFile(i)} className="text-slate-400 hover:text-rose-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Live Processing Status */}
      {uploadedDocs.length > 0 && (
        <Card>
          <h3 className="mb-3 text-sm font-semibold">Processing Pipeline Status</h3>
          <div className="space-y-3">
            {uploadedDocs.map((doc) => (
              <div key={doc.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {doc.status === "completed" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    ) : doc.status === "failed" ? (
                      <AlertCircle className="h-4 w-4 text-rose-500" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    )}
                    <span className="text-sm font-medium">{doc.filename}</span>
                    <Badge variant={doc.status === "completed" ? "success" : doc.status === "failed" ? "danger" : "info"}>
                      {doc.status}
                    </Badge>
                  </div>
                  {doc.status === "completed" && (
                    <Button size="sm" onClick={() => onOpenWorkspace(doc.id)}>
                      Open Workspace
                    </Button>
                  )}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full transition-all duration-300 ${
                      doc.status === "failed" ? "bg-rose-500" : "bg-indigo-500"
                    }`}
                    style={{ width: `${doc.progress}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {doc.error_message || doc.status_message}
                  {doc.status === "completed" && ` · ${doc.category} · ${doc.processing_time_ms} ms`}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
