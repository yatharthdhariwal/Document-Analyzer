import React, { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import type { DocumentItem } from "./types";
import { DocuGeniePage } from "./pages/DocuGeniePage";

export default function App() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);

  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  const refreshDocuments = useCallback(async () => {
    try {
      const res = await api.listDocuments();
      setDocuments(res.documents);
    } catch {
      // backend may still be starting
    }
  }, []);

  useEffect(() => {
    refreshDocuments();
  }, [refreshDocuments]);

  return <DocuGeniePage documents={documents} onRefresh={refreshDocuments} />;
}
