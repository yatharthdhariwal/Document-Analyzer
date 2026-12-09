import React, { useEffect, useState } from "react";
import { Download, Search } from "lucide-react";
import { api } from "../api/client";
import { Badge, Button, Card } from "../components/ui";
import type { DocumentItem, EntityItem } from "../types";

const ENTITY_TYPES = [
  "All",
  "PERSON",
  "ORGANIZATION",
  "EMAIL",
  "PHONE",
  "DATE",
  "DEADLINE",
  "MONEY",
  "ADDRESS",
  "CONTRACT_DURATION",
  "OBLIGATION",
  "TECHNICAL_SPEC",
];

export function EntitiesPage({ documents }: { documents: DocumentItem[] }) {
  const [entities, setEntities] = useState<EntityItem[]>([]);
  const [entityType, setEntityType] = useState("All");
  const [docId, setDocId] = useState<number | undefined>(undefined);
  const [search, setSearch] = useState("");

  useEffect(() => {
    api
      .listEntities({ document_id: docId, entity_type: entityType, search: search || undefined })
      .then((res) => setEntities(res.entities))
      .catch(() => setEntities([]));
  }, [docId, entityType, search]);

  const exportUrl = (fmt: "json" | "csv") =>
    `/api/entities/export?format=${fmt}${docId ? `&document_id=${docId}` : ""}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold">Extracted Information</h1>
          <p className="text-xs text-slate-500">
            Structured entities with source excerpts, page references, and deterministic extraction confidence.
          </p>
        </div>
        <div className="flex gap-2">
          <a href={exportUrl("json")} download>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </Button>
          </a>
          <a href={exportUrl("csv")} download>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </a>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search extracted values..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            {ENTITY_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={docId || ""}
            onChange={(e) => setDocId(e.target.value ? Number(e.target.value) : undefined)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="">All Documents</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.filename}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900/50">
            <tr>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Extracted Value</th>
              <th className="px-4 py-3">Document & Page</th>
              <th className="px-4 py-3">Source Excerpt</th>
              <th className="px-4 py-3">Method / Conf</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {entities.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  No extracted entities match your filter.
                </td>
              </tr>
            ) : (
              entities.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <Badge variant="info">{e.entity_type}</Badge>
                  </td>
                  <td className="px-4 py-3 font-medium text-sm">{e.value}</td>
                  <td className="px-4 py-3 text-slate-500">
                    {e.filename} · p.{e.page_number}
                  </td>
                  <td className="max-w-md px-4 py-3 text-slate-500">{e.source_excerpt || "—"}</td>
                  <td className="px-4 py-3 text-slate-400">
                    {e.extraction_method} · {Math.round(e.confidence * 100)}%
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
